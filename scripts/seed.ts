import type { db } from '../src/db'
import { words, sentences, lessons, lessonItems, userProgress, userStats } from '../src/db/schema'
import { eq, max, sql } from 'drizzle-orm'
import { ensureCurriculumSchema } from '../src/db/curriculum-schema'
import { buildContentPlan, validateLessonPlan, type ContentPlan } from './build-lesson-items'

type Database = typeof db
type LessonRow = typeof lessons.$inferSelect
type ItemRow = typeof lessonItems.$inferSelect
type WordRow = typeof words.$inferSelect

function chunk<T>(values: T[], size = 80): T[][] {
	const result: T[][] = []
	for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size))
	return result
}

// Урок определяется темой, типом и порядковым номером внутри этого типа.
function lessonKeys(rows: Pick<LessonRow, 'id' | 'topic' | 'type' | 'orderNum'>[]) {
	const counters = new Map<string, number>()
	const keyById = new Map<number, string>()
	for (const lesson of [...rows].sort((a, b) => a.orderNum - b.orderNum)) {
		const group = `${lesson.topic}:${lesson.type}`
		const number = (counters.get(group) ?? 0) + 1
		counters.set(group, number)
		keyById.set(lesson.id, `${group}:${number}`)
	}
	return keyById
}

function oldIntroductions(rows: LessonRow[], items: ItemRow[], dictionary: WordRow[]) {
	const result = new Map<number, string[]>()
	const wordById = new Map(dictionary.map(word => [word.id, word]))
	const seen = new Set<number>()
	for (const lesson of [...rows].sort((a, b) => a.orderNum - b.orderNum)) {
		if (lesson.type !== 'new') continue
		const planned = items.filter(item => item.lessonId === lesson.id && item.wordId !== null)
		const introduced: string[] = []
		for (const id of new Set(planned.map(item => item.wordId!))) {
			const word = wordById.get(id)
			if (!word) continue
			if (word.introducedAt !== null ? word.introducedAt === lesson.orderNum : !seen.has(id)) introduced.push(word.ar)
			seen.add(id)
		}
		result.set(lesson.id, introduced)
	}
	return result
}

export async function seedContent(database: Database, plan: ContentPlan = buildContentPlan()) {
	const errors = validateLessonPlan(plan)
	if (errors.length) throw new Error(errors.join('\n'))
	await ensureCurriculumSchema(database)

	// Полностью готовим новую программу в одной транзакции.
	// При ошибке изменения содержимого и прогресса откатываются вместе.
	return database.transaction(async tx => {
		const oldStats = await tx.select().from(userStats)
		const oldProgress = await tx.select().from(userProgress)
		const oldLessons = await tx.select().from(lessons)
		const oldItems = await tx.select().from(lessonItems)
		const oldWords = await tx.select().from(words)
		const [sentenceMax] = await tx.select({ value: max(sentences.id) }).from(sentences)
		const sentenceOffset = sentenceMax.value ?? 0
		const oldKeys = lessonKeys(oldLessons)
		const oldIntroduced = oldIntroductions(oldLessons, oldItems, oldWords)
		// При добавлении тем в конец курса сохраняем ссылки, попытки и прогресс без переноса.
		const previousIds = new Map([...oldKeys].map(([id, key]) => [key, id]))
		const keysByOrder = lessonKeys(plan.lessons.map(lesson => ({ ...lesson, id: lesson.orderNum })))
		const extendsCourse = oldLessons.length > 0 && oldLessons.every(previous => {
			const next = plan.lessons[previous.orderNum - 1]
			if (next?.topic !== previous.topic || next.type !== previous.type) return false
			const introduced = oldIntroduced.get(previous.id) ?? []
			const targets = plan.words.filter(word => word.introducedAt === previous.orderNum)
			return targets.length === introduced.length && targets.every(word => introduced.includes(word.ar))
		})
		const oldWordByAr = new Map(oldWords.map(word => [word.ar, word]))
		const oldWordById = new Map(oldWords.map(word => [word.id, word]))

		// Сохраняем идентификаторы уже существующих слов и их пользовательский прогресс.
		const wordIds = new Map<number, number>()
		const wordByAr = new Map(plan.words.map(word => [word.ar, word]))
		const values = plan.words.map(word => ({
			id: oldWordByAr.get(word.ar)?.id,
			ar: word.ar, arPlain: word.ar_plain, ru: word.ru, tr: word.transcription ?? null,
			level: word.level, topic: word.topic, pos: word.pos, source: word.source,
			introducedAt: word.introducedAt
		}))
		for (const batch of chunk(values)) {
			const inserted = await tx.insert(words).values(batch).onConflictDoUpdate({
				target: words.id,
				set: {
					arPlain: sql`excluded.ar_plain`, ru: sql`excluded.ru`, tr: sql`excluded.tr`,
					level: sql`excluded.level`, topic: sql`excluded.topic`, pos: sql`excluded.pos`,
					source: sql`excluded.source`, introducedAt: sql`excluded.introduced_at`
				}
			}).returning({ id: words.id, ar: words.ar })
			for (const word of inserted) wordIds.set(wordByAr.get(word.ar)!.id, word.id)
		}
		const activeIds = new Set(wordIds.values())
		for (const oldWord of oldWords) {
			if (!activeIds.has(oldWord.id) && oldWord.introducedAt !== null) {
				await tx.update(words).set({ introducedAt: null }).where(eq(words.id, oldWord.id))
			}
		}

		await tx.delete(lessonItems)
		await tx.delete(lessons)
		await tx.delete(sentences)

		for (const batch of chunk(plan.sentences)) {
			await tx.insert(sentences).values(batch.map(sentence => ({
				id: sentenceOffset + sentence.id, level: sentence.level, topic: sentence.topic,
				arWithGap: sentence.arWithGap, ru: sentence.ru, tr: sentence.tr ?? null,
				answer: sentence.answer, blocks: JSON.stringify(sentence.blocks)
			})))
		}
		let nextLessonId = Math.max(0, ...oldLessons.map(lesson => lesson.id)) + 1
		const insertedLessons = await tx.insert(lessons).values(plan.lessons.map(lesson => ({
			id: previousIds.get(keysByOrder.get(lesson.orderNum)!) ?? nextLessonId++,
			level: 'A1', orderNum: lesson.orderNum, topic: lesson.topic, type: lesson.type, title: lesson.title
		}))).returning()
		const lessonByOrder = new Map(insertedLessons.map(lesson => [lesson.orderNum, lesson]))
		const rows = plan.lessons.flatMap(lesson => lesson.exercises.flatMap(exercise => exercise.wordIds.map(wordId => ({
			lessonId: lessonByOrder.get(lesson.orderNum)!.id,
			wordId: wordIds.get(wordId)!,
			sentenceId: exercise.sentenceId === undefined ? null : sentenceOffset + exercise.sentenceId,
			exerciseType: exercise.type, orderInLesson: exercise.orderInLesson
		}))))
		for (const batch of chunk(rows, 180)) await tx.insert(lessonItems).values(batch)

		const result = { words: plan.words.length, sentences: plan.sentences.length, lessons: plan.lessons.length }
		if (extendsCourse) return result

		const newKeys = lessonKeys(insertedLessons)
		const oldOrderToNewOrder = new Map<number, number>()
		const lessonByKey = new Map(insertedLessons.map(lesson => [newKeys.get(lesson.id), lesson]))
		for (const oldLesson of oldLessons) {
			const mapped = lessonByKey.get(oldKeys.get(oldLesson.id))
			if (mapped) oldOrderToNewOrder.set(oldLesson.orderNum, mapped.orderNum)
		}

		// Старый номер урока больше не равен новому. Засчитываем новый урок
		// только когда все его новые слова уже изучались в завершённых уроках.
		const statsUpdates = oldStats.flatMap(stats => {
			const completedIds = new Set(JSON.parse(stats.completedLessons) as number[])
			const learnedWords = new Set([...completedIds].flatMap(id => oldIntroduced.get(id) ?? []))
			const completedKeys = new Set([...completedIds].map(id => oldKeys.get(id)).filter(Boolean))
			const completed = insertedLessons.filter(lesson => {
				if (lesson.type === 'new') {
					const targets = plan.words.filter(word => word.introducedAt === lesson.orderNum)
					return targets.length > 0 && targets.every(word => learnedWords.has(word.ar))
				}
				// При повторной сборке той же программы сохраняем завершённые закрепления.
				return completedKeys.has(newKeys.get(lesson.id)) &&
					plan.words.filter(word => word.topic === lesson.topic).every(word => learnedWords.has(word.ar))
			}).map(lesson => lesson.id)
			const startLesson = oldOrderToNewOrder.get(stats.startLesson) ?? 1
			if (startLesson === stats.startLesson && completed.length === completedIds.size && completed.every(id => completedIds.has(id))) return []
			return [{ ...stats, completedLessons: JSON.stringify(completed), startLesson }]
		})
		for (const batch of chunk(statsUpdates)) {
			await tx.insert(userStats).values(batch).onConflictDoUpdate({
				target: userStats.id,
				set: { completedLessons: sql`excluded.completed_lessons`, startLesson: sql`excluded.start_lesson` }
			})
		}

		// Переносим интервалы повторений относительно нового порядка уроков.
		// Сами оценки, ошибки, XP, гемы и серии остаются в существующих записях.
		const progressUpdates = oldProgress.flatMap(progress => {
			const oldWord = oldWordById.get(progress.wordId)
			const word = oldWord && wordByAr.get(oldWord.ar)
			if (!word) return []
			const previous = progress.lastSeenLessonOrder
			const due = progress.dueLessonOrder
			const lastSeenLessonOrder = previous === null ? null : Math.max(word.introducedAt, oldOrderToNewOrder.get(previous) ?? previous)
			const dueLessonOrder = due === null ? null : lastSeenLessonOrder !== null && previous !== null
				? lastSeenLessonOrder + Math.max(1, due - previous)
				: Math.max(word.introducedAt + 1, oldOrderToNewOrder.get(due) ?? due)
			const wordId = wordIds.get(word.id)!
			return wordId !== progress.wordId || lastSeenLessonOrder !== previous || dueLessonOrder !== due
				? [{ ...progress, wordId, lastSeenLessonOrder, dueLessonOrder }] : []
		})
		for (const batch of chunk(progressUpdates)) {
			await tx.insert(userProgress).values(batch).onConflictDoUpdate({
				target: userProgress.id,
				set: { wordId: sql`excluded.word_id`, lastSeenLessonOrder: sql`excluded.last_seen_lesson_order`, dueLessonOrder: sql`excluded.due_lesson_order` }
			})
		}
		return result
	})
}

async function main() {
	const plan = buildContentPlan()
	const errors = validateLessonPlan(plan)
	if (errors.length) throw new Error(errors.join('\n'))
	if (process.env.HARF_CONTENT_DRY_RUN === '1' || process.argv.includes('--dry-run')) {
		console.log(`Проверочная сборка: ${plan.words.length} слов, ${plan.sentences.length} предложений, ${plan.lessons.length} уроков. База данных не требуется.`)
		return
	}
	const { db } = await import('../src/db')
	const result = await seedContent(db, plan)
	console.log(`Готово: ${result.words} слов, ${result.sentences} предложений, ${result.lessons} уроков. Прогресс перенесён.`)
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/scripts/seed.ts') || process.argv[1] === 'scripts/seed.ts') {
	main().catch(error => {
		console.error('Пересборка не завершена.', error instanceof Error ? error.name : '')
		process.exitCode = 1
	})
}

