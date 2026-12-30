import { randomUUID } from 'node:crypto'
import { and, asc, eq, isNull, lt, sql } from 'drizzle-orm'
import { db } from '@/db'
import { learningAttempts, lessonItems, lessons, userStats } from '@/db/schema'
import { publicExercise, type StoredExercise } from '@/lib/exercises'
import type { FeedbackMap, LessonResult } from '@/lib/exercise-types'
import { AttemptError, checkAnswer, checkPair, summarizeFeedback } from '@/lib/exercise-feedback'
import { computeStreak, getOrCreateStats, today, updateStrengths, type DbTransaction } from '@/lib/session'

export { AttemptError }

export function validDeviceId(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0 && value.length <= 128
}

// В существующих базах таблицы попыток ещё нет. Создаём её при первом запуске,
// не изменяя таблицы контента и пользовательского прогресса.
let storageReady: Promise<unknown> | undefined
export async function ensureAttemptStorage() {
	storageReady ??= db.run(sql`CREATE TABLE IF NOT EXISTS learning_attempts (
		id TEXT PRIMARY KEY NOT NULL,
		device_id TEXT NOT NULL,
		lesson_id INTEGER,
		lesson_order INTEGER,
		exercises TEXT NOT NULL,
		feedback TEXT NOT NULL DEFAULT '{}',
		result TEXT
	)`).catch(error => {
		storageReady = undefined
		throw error
	})
	await storageReady
}

export async function createAttempt(
	deviceId: string,
	exercises: StoredExercise[],
	lessonId: number | null = null,
	lessonOrder: number | null = null
) {
	if (exercises.length === 0) throw new AttemptError('no exercises', 404)
	await ensureAttemptStorage()
	const attemptId = randomUUID()
	await db.transaction(async tx => {
		if (lessonId !== null && lessonOrder !== null) {
			const stats = await getOrCreateStats(deviceId, tx)
			const completed: number[] = JSON.parse(stats.completedLessons)
			if (!completed.includes(lessonId)) {
				const previous = await tx.selectDistinct({ id: lessons.id }).from(lessons)
					.innerJoin(lessonItems, eq(lessonItems.lessonId, lessons.id))
					.where(lt(lessons.orderNum, lessonOrder))
				if (previous.some(lesson => !completed.includes(lesson.id))) {
					throw new AttemptError('lesson is locked', 403)
				}
			}
		}
		await tx.insert(learningAttempts).values({
			id: attemptId, deviceId, lessonId, lessonOrder,
			exercises: JSON.stringify(exercises)
		})
	})
	return { attemptId, exercises: exercises.map(exercise => publicExercise(exercise, lessonId !== null)) }
}

type AttemptKey = { attemptId: string; deviceId: string; lessonId: number | null }

export function readAttemptKey(body: Record<string, unknown>, lessonId: number | null): AttemptKey {
	if (!validDeviceId(body.deviceId) || typeof body.attemptId !== 'string' || !body.attemptId || body.attemptId.length > 128) {
		throw new AttemptError('deviceId and attemptId required')
	}
	return { attemptId: body.attemptId, deviceId: body.deviceId, lessonId }
}

async function loadAttempt(tx: DbTransaction, key: AttemptKey) {
	const [attempt] = await tx.select().from(learningAttempts).where(and(
		eq(learningAttempts.id, key.attemptId),
		eq(learningAttempts.deviceId, key.deviceId),
		key.lessonId === null ? isNull(learningAttempts.lessonId) : eq(learningAttempts.lessonId, key.lessonId)
	)).limit(1)
	if (!attempt) throw new AttemptError('attempt not found', 404)
	return {
		attempt,
		exercises: JSON.parse(attempt.exercises) as StoredExercise[],
		feedback: JSON.parse(attempt.feedback) as FeedbackMap
	}
}

function recordResponse(exercise: StoredExercise, feedback: FeedbackMap, response: unknown) {
	const previous = feedback[exercise.id]
	if (previous?.complete) return previous
	const result = exercise.type === 'match_pairs'
		? checkPair(exercise, previous, response)
		: checkAnswer(exercise, response)
	feedback[exercise.id] = result
	return result
}

export async function submitAttemptAnswer(key: AttemptKey, exerciseId: unknown, response: unknown) {
	await ensureAttemptStorage()
	return db.transaction(async tx => {
		const { attempt, exercises, feedback } = await loadAttempt(tx, key)
		const exercise = exercises.find(item => item.id === exerciseId)
		if (!exercise) throw new AttemptError('exercise not found', 404)
		const previous = feedback[exercise.id]
		if (previous?.complete) return previous
		if (attempt.result) throw new AttemptError('attempt completed', 409)

		const result = recordResponse(exercise, feedback, response)
		await tx.update(learningAttempts).set({ feedback: JSON.stringify(feedback) }).where(eq(learningAttempts.id, attempt.id))
		return result
	})
}

// В уроке отправляем фактические ответы одной пачкой после последнего задания.
// Старые клиенты могут по-прежнему сохранять каждый ответ отдельно.
function recordLessonResponses(exercises: StoredExercise[], feedback: FeedbackMap, responses: unknown) {
	if (responses === undefined) return
	const maxResponses = exercises.reduce((total, exercise) =>
		total + (exercise.type === 'match_pairs' ? exercise.pairs.length * 2 : 1), 0)
	if (!Array.isArray(responses) || responses.length > maxResponses) throw new AttemptError('invalid responses')
	for (const entry of responses) {
		if (typeof entry !== 'object' || entry === null) throw new AttemptError('invalid response')
		const { exerciseId, response } = entry as { exerciseId?: unknown; response?: unknown }
		const exercise = exercises.find(item => item.id === exerciseId)
		if (!exercise) throw new AttemptError('exercise not found', 404)
		recordResponse(exercise, feedback, response)
	}
}

function countResults(exercises: StoredExercise[], feedback: FeedbackMap, countPairs = false) {
	if (exercises.some(exercise => !feedback[exercise.id]?.complete)) {
		throw new AttemptError('complete all exercises first', 409)
	}
	const { total, correctCount } = summarizeFeedback(exercises, feedback, countPairs)
	return { total, correctCount }
}

// Начисления и прогресс фиксируются в одной транзакции. Повторный запрос
// завершения возвращает сохранённый результат без дополнительных начислений.
export async function finishLessonAttempt(key: AttemptKey, responses?: unknown): Promise<LessonResult> {
	await ensureAttemptStorage()
	return db.transaction(async tx => {
		const { attempt, exercises, feedback } = await loadAttempt(tx, key)
		if (attempt.result) return JSON.parse(attempt.result) as LessonResult
		if (attempt.lessonId === null || attempt.lessonOrder === null) throw new AttemptError('invalid lesson attempt')
		const [lesson] = await tx.select().from(lessons).where(eq(lessons.id, attempt.lessonId)).limit(1)
		if (!lesson || lesson.orderNum !== attempt.lessonOrder) throw new AttemptError('lesson changed, restart it', 409)
		recordLessonResponses(exercises, feedback, responses)
		const { correctCount, total } = countResults(exercises, feedback, lesson.type === 'pairs')

		// За один урок слово получает одну оценку. Ошибка в любом задании
		// переводит его на ближайшее повторение, даже если позже был верный ответ.
		const wordResults = new Map<number, boolean>()
		for (const exercise of exercises) {
			const result = feedback[exercise.id]
			if (exercise.type === 'match_pairs' && result.type === 'pairs') {
				for (const pair of exercise.pairs) {
					const correct = !result.wrongLeftIds.includes(pair.leftId)
					wordResults.set(pair.wordId, (wordResults.get(pair.wordId) ?? true) && correct)
				}
			} else if (exercise.type !== 'match_pairs') {
				wordResults.set(exercise.wordId, (wordResults.get(exercise.wordId) ?? true) && result.correct)
			}
		}
		await updateStrengths(key.deviceId, wordResults, attempt.lessonOrder, tx)

		const stats = await getOrCreateStats(key.deviceId, tx)
		const xpGain = Math.round(10 + correctCount / total * 10)
		const gemGain = 5
		const { streak, freezeCount } = computeStreak(stats.lastActivityDate, stats.streak, stats.freezeCount)
		const completed: number[] = JSON.parse(stats.completedLessons)
		if (!completed.includes(attempt.lessonId)) completed.push(attempt.lessonId)
		const contentLessons = await tx.selectDistinct({ id: lessons.id, orderNum: lessons.orderNum }).from(lessons)
			.innerJoin(lessonItems, eq(lessonItems.lessonId, lessons.id)).orderBy(asc(lessons.orderNum))
		const nextLessonId = contentLessons.find(item => !completed.includes(item.id))?.id ?? null
		const result: LessonResult = {
			xpGain, gemGain, streak, correctCount, total,
			xp: stats.xp + xpGain, gems: stats.gems + gemGain, completedLessons: completed, nextLessonId
		}
		await tx.update(userStats).set({
			xp: stats.xp + xpGain, gems: stats.gems + gemGain, streak, freezeCount,
			lastActivityDate: today(), completedLessons: JSON.stringify(completed)
		}).where(eq(userStats.id, stats.id))
		await tx.update(learningAttempts).set({ feedback: JSON.stringify(feedback), result: JSON.stringify({ ...result, completedOn: today() }) }).where(eq(learningAttempts.id, attempt.id))
		return result
	})
}

export async function finishPlacementAttempt(key: AttemptKey) {
	await ensureAttemptStorage()
	return db.transaction(async tx => {
		const { attempt, exercises, feedback } = await loadAttempt(tx, key)
		if (attempt.result) return JSON.parse(attempt.result) as { startLesson: number }
		const { correctCount, total } = countResults(exercises, feedback)
		const ratio = correctCount / total
		const stats = await getOrCreateStats(key.deviceId, tx)
		const allLessons = await tx.selectDistinct({ id: lessons.id, orderNum: lessons.orderNum, type: lessons.type }).from(lessons)
			.innerJoin(lessonItems, eq(lessonItems.lessonId, lessons.id)).orderBy(asc(lessons.orderNum))
		const introductory = allLessons.filter(lesson => lesson.type === 'new')
		const slot = ratio >= 0.9 ? 3 : ratio >= 0.7 ? 2 : ratio >= 0.5 ? 1 : 0
		const startLesson = introductory[Math.min(slot, introductory.length - 1)]?.orderNum ?? 1
		const completedBefore = allLessons.filter(lesson => lesson.orderNum < startLesson).map(lesson => lesson.id)
		const completed = [...new Set([...(JSON.parse(stats.completedLessons) as number[]), ...completedBefore])]
		await tx.update(userStats).set({ startLesson, completedLessons: JSON.stringify(completed) }).where(eq(userStats.id, stats.id))
		const result = { startLesson }
		await tx.update(learningAttempts).set({ result: JSON.stringify(result) }).where(eq(learningAttempts.id, attempt.id))
		return result
	})
}
