import { db } from '@/db'
import { words, sentences, lessonItems, lessons } from '@/db/schema'
import { asc, eq, lte, lt, inArray } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { getDueWords } from '@/lib/session'
import type { AnswerExercise, Exercise, PairDefinition, PracticeExercise } from '@/lib/exercise-types'

// Транскрипция русскими буквами показывается только во флешкартах урока,
// в самих упражнениях её нет.

export type StoredExercise =
	| AnswerExercise
	| {
			id: string
			type: 'match_pairs'
			pairs: (PairDefinition & { wordId: number })[]
	  }

const MAX_LESSON_EXERCISES = 14

// Перемешать массив (Fisher–Yates)
export function shuffle<T>(arr: T[]): T[] {
	const a = [...arr]
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1))
		;[a[i], a[j]] = [a[j], a[i]]
	}
	return a
}

// Собрать варианты ответа: правильный + дистракторы из пула
export function buildOptions(answer: string, pool: string[], count: number, fallback: string[] = []): string[] {
	const unique = [...new Set(pool.filter(p => p && p !== answer))]
	const picked = shuffle(unique).slice(0, count - 1)
	const remaining = count - 1 - picked.length
	if (remaining > 0) {
		const available = [...new Set(fallback.filter(p => p && p !== answer && !picked.includes(p)))]
		picked.push(...shuffle(available).slice(0, remaining))
	}
	return shuffle([answer, ...picked])
}

function shuffleBlocks(blocks: string[]): string[] {
	const mixed = shuffle(blocks)
	if (mixed.every((block, index) => block === blocks[index])) {
		const different = mixed.findIndex(block => block !== mixed[0])
		if (different !== -1) [mixed[0], mixed[different]] = [mixed[different], mixed[0]]
	}
	return mixed
}

// В уроке решение нужно для мгновенного отклика. Во вступительном тесте
// отправляем только вопрос, сохраняя проверку каждого ответа на сервере.
export function publicExercise(exercise: StoredExercise, includeSolution = false): Exercise | PracticeExercise {
	if (exercise.type === 'match_pairs') {
		const question = {
			id: exercise.id,
			type: exercise.type,
			left: exercise.pairs.map(pair => ({ id: pair.leftId, ar: pair.ar })),
			right: shuffle(exercise.pairs.map(pair => ({ id: pair.rightId, ru: pair.ru })))
		}
		return includeSolution
			? { ...question, pairs: exercise.pairs.map(({ leftId, rightId, ar, ru }) => ({ leftId, rightId, ar, ru })) }
			: question
	}
	if (includeSolution) return exercise
	const { answer, ...question } = exercise
	return question
}

// Собрать упражнения для урока
export async function buildLesson(lessonId: number, deviceId?: string) {
	const [lesson] = await db
		.select()
		.from(lessons)
		.where(eq(lessons.id, lessonId))
		.limit(1)

	if (!lesson) return null

	const items = await db
		.select()
		.from(lessonItems)
		.where(eq(lessonItems.lessonId, lessonId))
		.orderBy(asc(lessonItems.id))

	// Уроки-заглушки (без упражнений) не открываются
	if (items.length === 0) return null

	const allWords = await db.select().from(words)
	const allSentences = await db.select().from(sentences)

	const wordById = new Map(allWords.map(w => [w.id, w]))
	const sentenceById = new Map(allSentences.map(s => [s.id, s]))

	// Основной пул вариантов — слова предыдущих и текущего уроков.
	// Общий словарь используем, только если вариантов не хватает.
	const pastLessonRows = await db
		.select({ id: lessons.id })
		.from(lessons)
		.where(lte(lessons.orderNum, lesson.orderNum))
	const pastItems = await db
		.select({ wordId: lessonItems.wordId })
		.from(lessonItems)
		.where(
			inArray(
				lessonItems.lessonId,
				pastLessonRows.map(r => r.id)
			)
		)
	const taughtWordIds = new Set(
		pastItems.map(i => i.wordId).filter((x): x is number => !!x)
	)
	const taughtWords = allWords.filter(w => taughtWordIds.has(w.id))

	// Новые слова урока — те, что не встречались в уроках до текущего.
	// Именно они попадают во флешкарты; слова для повторения — нет.
	const previousLessonRows = await db
		.select({ id: lessons.id })
		.from(lessons)
		.where(lt(lessons.orderNum, lesson.orderNum))
	const previousItems = previousLessonRows.length
		? await db
				.select({ wordId: lessonItems.wordId })
				.from(lessonItems)
				.where(
					inArray(
						lessonItems.lessonId,
						previousLessonRows.map(r => r.id)
					)
				)
		: []
	const previouslyTaughtWordIds = new Set(
		previousItems.map(i => i.wordId).filter((x): x is number => !!x)
	)
	const currentWordIds = new Set(
		items.map(i => i.wordId).filter((x): x is number => !!x)
	)
	const newWordIds = new Set(
		[...currentWordIds].filter(id => !previouslyTaughtWordIds.has(id))
	)
	// Резервируем последнее задание для пар, даже в старых уроках без него.
	const plannedPairIds = items.filter(item => item.exerciseType === 'match_pairs').map(item => item.wordId)
	const pairIds = [...new Set(plannedPairIds)].filter((id): id is number => id !== null && wordById.has(id))
	const fallbackPairIds = [...newWordIds, ...currentWordIds].filter(id => wordById.has(id))
	const matchWords = [...new Set(pairIds.length > 0 ? pairIds : fallbackPairIds)]
		.slice(0, 5).map(id => wordById.get(id)!)

	const dueWords = deviceId
		? await getDueWords(deviceId, lesson.orderNum, 6, [...newWordIds, ...matchWords.map(word => word.id)])
		: []
	const availableWords = [...new Map([...taughtWords, ...dueWords].map(w => [w.id, w])).values()]
	const translations = availableWords.map(w => w.ru)
	const spellings = availableWords.map(w => w.ar)
	const allTranslations = allWords.map(w => w.ru)
	const allSpellings = allWords.map(w => w.ar)
	const exercises: AnswerExercise[] = []

	for (const item of items) {
		const w = item.wordId ? wordById.get(item.wordId) : null
		const s = item.sentenceId ? sentenceById.get(item.sentenceId) : null

		switch (item.exerciseType) {
			case 'translate': {
				if (!w) break
				exercises.push({
					id: `t-${item.id}`,
					type: 'translate',
					wordId: w.id,
					promptAr: w.ar,
					options: buildOptions(
						w.ru,
						translations,
						4,
						allTranslations
					),
					answer: w.ru
				})
				break
			}
			case 'choose_spelling': {
				if (!w) break
				exercises.push({
					id: `s-${item.id}`,
					type: 'choose_spelling',
					wordId: w.id,
					promptRu: w.ru,
					options: buildOptions(
						w.ar,
						spellings,
						3,
						allSpellings
					),
					answer: w.ar
				})
				break
			}
			case 'fill_gap': {
				if (!s || !w) break
				const vocalized = /[\u064B-\u065F\u0670]/.test(s.answer)
				const tokens = (pool: typeof allWords) => pool.flatMap(w =>
					(vocalized ? w.ar : w.arPlain).split(/\s+/).map(token => token.replace(/[؟،,.!?]/g, ''))
				)
				exercises.push({
					id: `g-${item.id}`,
					type: 'fill_gap',
					sentenceId: s.id,
					wordId: w.id,
					arWithGap: s.arWithGap,
					ru: s.ru,
					options: buildOptions(
						s.answer,
						tokens(availableWords),
						4,
						tokens(allWords)
					),
					answer: s.answer
				})
				break
			}
			case 'build_sentence': {
				if (!s || !w) break
				const blocks = JSON.parse(s.blocks) as string[]
				// Правильный ответ — вся фраза из блоков в исходном порядке,
				// а не s.answer (это одно слово для заполнения пропуска).
				const answer = blocks.join(' ')
				exercises.push({
					id: `b-${item.id}`,
					type: 'build_sentence',
					sentenceId: s.id,
					wordId: w.id,
					ru: s.ru,
					blocks: shuffleBlocks(blocks),
					answer
				})
				break
			}
		}
	}

	// Сохраняем задания для новых слов, затем отдаём свободные места
	// персональным повторам. Оставшиеся места занимают плановые повторы.
	const regularLimit = MAX_LESSON_EXERCISES - 1
	const targets = exercises.filter(exercise => newWordIds.has(exercise.wordId)).slice(0, regularLimit)
	const plannedReviews = exercises.filter(exercise => !newWordIds.has(exercise.wordId))
	const selectedDue = dueWords.slice(0, regularLimit - targets.length)
	const selectedDueIds = new Set(selectedDue.map(word => word.id))
	const duePlanned = selectedDue.flatMap(word => {
		const review = plannedReviews.find(exercise => exercise.wordId === word.id)
		return review ? [review] : []
	})
	const remainingReviews = plannedReviews.filter(exercise => !selectedDueIds.has(exercise.wordId))
		.slice(0, regularLimit - targets.length - selectedDue.length)
	const keptIds = new Set([...targets, ...duePlanned, ...remainingReviews].map(exercise => exercise.id))
	const limitedExercises: StoredExercise[] = exercises.filter(exercise => keptIds.has(exercise.id))
	const plannedDueIds = new Set(duePlanned.map(exercise => exercise.wordId))
	for (const [index, word] of selectedDue.filter(word => !plannedDueIds.has(word.id)).entries()) {
		const review: AnswerExercise = index % 2 === 0
			? {
				id: `r-${word.id}`, type: 'translate', wordId: word.id,
				promptAr: word.ar, options: buildOptions(word.ru, translations, 4, allTranslations), answer: word.ru
			}
			: {
				id: `r-${word.id}`, type: 'choose_spelling', wordId: word.id,
				promptRu: word.ru, options: buildOptions(word.ar, spellings, 3, allSpellings), answer: word.ar
			}
		limitedExercises.push(review)
	}

	// Соединение пар всегда завершает урок.
	if (matchWords.length > 0) {
		limitedExercises.push({
			id: 'm-pairs',
			type: 'match_pairs',
			pairs: matchWords.map(word => ({
				wordId: word.id, ar: word.ar, ru: word.ru,
				leftId: randomUUID(), rightId: randomUUID()
			}))
		})
	}

	// Флешкарты: уникальные новые слова урока. Порядок сохраняем таким,
	// как он задан в контенте: для чисел 0, 1, 2 ... 10, 11, 12 ...
	const cardMap = new Map<
		number,
		{ wordId: number; ar: string; arPlain: string; ru: string; tr?: string }
	>()
	for (const item of items) {
		if (!item.wordId || !newWordIds.has(item.wordId)) continue
		const w = wordById.get(item.wordId)
		if (w && !cardMap.has(w.id)) {
			cardMap.set(w.id, {
				wordId: w.id,
				ar: w.ar,
				arPlain: w.arPlain,
				ru: w.ru,
				tr: w.tr ?? undefined
			})
		}
	}
	const cards = [...cardMap.values()]
	return { lesson, exercises: limitedExercises, cards }
}
