import { passages } from './readings'
import { db } from '@/db'
import { words, sentences, lessonItems, lessons } from '@/db/schema'
import { asc, eq, inArray, lte } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { getDueWords } from '@/lib/session'
import { ensureCurriculumSchema } from '@/db/curriculum-schema'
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
		const left = shuffle(exercise.pairs)
		const right = shuffle(exercise.pairs)
		// Перемешиваем обе колонки и убираем совпадение правильных пар по строкам.
		if (left.length > 1) {
			for (const [index, pair] of left.entries()) {
				if (pair.rightId !== right[index].rightId) continue
				const next = (index + 1) % right.length
				;[right[index], right[next]] = [right[next], right[index]]
			}
		}
		const question = {
			id: exercise.id,
			type: exercise.type,
			left: left.map(pair => ({ id: pair.leftId, ar: pair.ar })),
			right: right.map(pair => ({ id: pair.rightId, ru: pair.ru }))
		}
		return includeSolution
			? { ...question, pairs: exercise.pairs.map(({ leftId, rightId, ar, ru }) => ({ leftId, rightId, ar, ru })) }
			: question
	}
	if (includeSolution) return exercise
	const { answer, ...question } = exercise
	return question
}

type WordRow = typeof words.$inferSelect
type SentenceRow = typeof sentences.$inferSelect
type LessonRow = typeof lessons.$inferSelect
type ItemRow = typeof lessonItems.$inferSelect

function makeIndividual(item: ItemRow, word: WordRow, sentence: SentenceRow | undefined, pool: WordRow[], fallback: WordRow[]): AnswerExercise | null {
	switch (item.exerciseType) {
		case 'translate':
			return {
				id: `t-${item.id}`, type: 'translate', wordId: word.id, promptAr: word.ar,
				options: buildOptions(word.ru, pool.map(w => w.ru), 4, fallback.map(w => w.ru)), answer: word.ru
			}
		case 'choose_spelling':
			return {
				id: `s-${item.id}`, type: 'choose_spelling', wordId: word.id, promptRu: word.ru,
				options: buildOptions(word.ar, pool.map(w => w.ar), 3, fallback.map(w => w.ar)), answer: word.ar
			}
		case 'fill_gap': {
			if (!sentence) return null
			const answer = sentence.answer.normalize('NFC')
			const vocalized = /[\u064B-\u065F\u0670]/.test(answer)
			const tokens = (values: WordRow[]) => values.flatMap(w =>
				(vocalized ? w.ar : w.arPlain).split(/\s+/).map(token => token.normalize('NFC').replace(/[؟،,.!?…]/g, ''))
			)
			return {
				id: `g-${item.id}`, type: 'fill_gap', sentenceId: sentence.id, wordId: word.id,
				arWithGap: sentence.arWithGap, ru: sentence.ru,
				options: buildOptions(answer, tokens(pool), 4, tokens(fallback)), answer
			}
		}
		case 'build_sentence': {
			if (!sentence) return null
			const blocks = JSON.parse(sentence.blocks) as string[]
			return {
				id: `b-${item.id}`, type: 'build_sentence', sentenceId: sentence.id, wordId: word.id,
				ru: sentence.ru, blocks: shuffleBlocks(blocks), answer: blocks.join(' ')
			}
		}
		default:
			return null
	}
}

function makePairs(id: string, matchWords: WordRow[]): StoredExercise {
	return {
		id, type: 'match_pairs',
		pairs: matchWords.map(word => ({
			wordId: word.id, ar: word.ar, ru: word.ru, leftId: randomUUID(), rightId: randomUUID()
		}))
	}
}

function makeCards(newWords: WordRow[]) {
	return newWords.map(word => ({ wordId: word.id, ar: word.ar, arPlain: word.arPlain, ru: word.ru, tr: word.tr ?? undefined }))
}

function orderedWords(items: ItemRow[], wordById: Map<number, WordRow>) {
	return [...new Set(items.map(item => item.wordId))].flatMap(id => {
		const word = id === null ? undefined : wordById.get(id)
		return word ? [word] : []
	})
}

// У новой программы порядок и состав всех типов уроков заданы валидатором.
// Персональное повторение заменяет только четыре старых задания урока new.
async function buildPlannedLesson(
	lesson: LessonRow, items: ItemRow[], allWords: WordRow[], wordById: Map<number, WordRow>,
	sentenceById: Map<number, SentenceRow>, deviceId?: string
) {
	const reading = passages(lesson.topic)
	const introduced = allWords.filter(word => (reading ? word.topic === lesson.topic : !passages(word.topic)) && word.introducedAt !== null && word.introducedAt <= lesson.orderNum)
	const older = introduced.filter(word => word.introducedAt! < lesson.orderNum)
	const olderIds = new Set(older.map(word => word.id))
	const itemWords = orderedWords(items, wordById)
	const newWords = lesson.type === 'new' ? itemWords.filter(word => word.introducedAt === lesson.orderNum) : []
	const reviewRows = !reading && lesson.type === 'new'
		? items.filter(item => item.exerciseType !== 'match_pairs' && item.wordId !== null && olderIds.has(item.wordId))
		: []
	const due = deviceId && reviewRows.length > 0
		? await getDueWords(deviceId, lesson.orderNum, reviewRows.length, allWords.filter(word => !olderIds.has(word.id)).map(word => word.id))
		: []
	const plannedReviewWords = orderedWords(reviewRows, wordById)
	const selectedReviews = [...new Map([...due, ...plannedReviewWords, ...older].map(word => [word.id, word])).values()]
		.filter(word => olderIds.has(word.id)).slice(0, reviewRows.length)
	const replacement = new Map(reviewRows.map((item, index) => [item.id, selectedReviews[index]]))
	const topicWords = introduced.filter(word => word.topic === lesson.topic)
	const pool = lesson.type === 'review' || lesson.type === 'pairs'
		? topicWords
		: lesson.type === 'master'
			? [...new Map([...topicWords, ...itemWords].map(word => [word.id, word])).values()]
			: [...new Map([...itemWords, ...selectedReviews, ...introduced].map(word => [word.id, word])).values()]

	const grouped = new Map<number, ItemRow[]>()
	for (const item of items) {
		const order = item.orderInLesson!
		const group = grouped.get(order) ?? []
		group.push(item)
		grouped.set(order, group)
	}
	const exercises: StoredExercise[] = []
	for (const [order, group] of grouped) {
		const item = group[0]
		if (item.exerciseType === 'match_pairs') {
			const matching = orderedWords(group, wordById)
			if (matching.length !== group.length) return null
			exercises.push(makePairs(`m-${lesson.id}-${order}`, matching))
		} else {
			const word = replacement.get(item.id) ?? (item.wordId === null ? undefined : wordById.get(item.wordId))
			if (!word || group.length !== 1) return null
			const exercise = makeIndividual(item, word, item.sentenceId === null ? undefined : sentenceById.get(item.sentenceId), pool, pool)
			if (!exercise) return null
			exercises.push(exercise)
		}
	}
	return { lesson, exercises, cards: makeCards(newWords) }
}

// Базы со старой программой продолжают открывать уроки до пересборки контента.
async function buildLegacyLesson(
	lesson: LessonRow, items: ItemRow[], allWords: WordRow[], wordById: Map<number, WordRow>,
	sentenceById: Map<number, SentenceRow>, deviceId?: string
) {
	const history = await db.select({ wordId: lessonItems.wordId, orderNum: lessons.orderNum }).from(lessonItems)
		.innerJoin(lessons, eq(lessonItems.lessonId, lessons.id)).where(lte(lessons.orderNum, lesson.orderNum))
	const previousIds = new Set(history.filter(row => row.orderNum < lesson.orderNum).map(row => row.wordId))
	const taughtIds = new Set(history.map(row => row.wordId))
	const newWords = orderedWords(items, wordById).filter(word => !previousIds.has(word.id))
	const newIds = new Set(newWords.map(word => word.id))
	const due = deviceId ? await getDueWords(deviceId, lesson.orderNum, 6, [...newIds]) : []
	const pool = [...new Map([...allWords.filter(word => taughtIds.has(word.id)), ...due].map(word => [word.id, word])).values()]
	const planned: AnswerExercise[] = []
	for (const item of items) {
		if (item.exerciseType === 'match_pairs' || item.wordId === null) continue
		const word = wordById.get(item.wordId)
		if (!word) continue
		const exercise = makeIndividual(item, word, item.sentenceId === null ? undefined : sentenceById.get(item.sentenceId), pool, allWords)
		if (exercise) planned.push(exercise)
	}
	const regularLimit = MAX_LESSON_EXERCISES - (newWords.length ? 1 : 0)
	const targets = planned.filter(exercise => newIds.has(exercise.wordId)).slice(0, regularLimit)
	const plannedReviews = planned.filter(exercise => !newIds.has(exercise.wordId))
	const selectedDue = due.slice(0, regularLimit - targets.length)
	const selectedIds = new Set(selectedDue.map(word => word.id))
	const matchedDue = selectedDue.flatMap(word => {
		const exercise = plannedReviews.find(item => item.wordId === word.id)
		return exercise ? [exercise] : []
	})
	const remaining = plannedReviews.filter(exercise => !selectedIds.has(exercise.wordId)).slice(0, regularLimit - targets.length - selectedDue.length)
	const kept = new Set([...targets, ...matchedDue, ...remaining].map(exercise => exercise.id))
	const exercises: StoredExercise[] = planned.filter(exercise => kept.has(exercise.id))
	const matchedIds = new Set(matchedDue.map(exercise => exercise.wordId))
	for (const [index, word] of selectedDue.filter(word => !matchedIds.has(word.id)).entries()) {
		const exercise: AnswerExercise = index % 2 === 0
			? { id: `r-${word.id}`, type: 'translate', wordId: word.id, promptAr: word.ar, options: buildOptions(word.ru, pool.map(w => w.ru), 4, allWords.map(w => w.ru)), answer: word.ru }
			: { id: `r-${word.id}`, type: 'choose_spelling', wordId: word.id, promptRu: word.ru, options: buildOptions(word.ar, pool.map(w => w.ar), 3, allWords.map(w => w.ar)), answer: word.ar }
		exercises.push(exercise)
	}
	if (newWords.length) exercises.push(makePairs('m-pairs', newWords))
	return { lesson, exercises, cards: makeCards(newWords) }
}

export async function buildLesson(lessonId: number, deviceId?: string) {
	await ensureCurriculumSchema(db)
	const [lesson] = await db.select().from(lessons).where(eq(lessons.id, lessonId)).limit(1)
	if (!lesson) return null
	const items = await db.select().from(lessonItems).where(eq(lessonItems.lessonId, lessonId))
		.orderBy(asc(lessonItems.orderInLesson), asc(lessonItems.id))
	if (!items.length) return null
	const allWords = await db.select().from(words)
	const sentenceIds = items.flatMap(item => item.sentenceId === null ? [] : [item.sentenceId])
	const allSentences = sentenceIds.length ? await db.select().from(sentences).where(inArray(sentences.id, sentenceIds)) : []
	const wordById = new Map(allWords.map(word => [word.id, word]))
	const sentenceById = new Map(allSentences.map(sentence => [sentence.id, sentence]))
	if (items.every(item => item.orderInLesson !== null && Number.isInteger(item.orderInLesson) && item.orderInLesson > 0)) {
		return buildPlannedLesson(lesson, items, allWords, wordById, sentenceById, deviceId)
	}
	return buildLegacyLesson(lesson, items, allWords, wordById, sentenceById, deviceId)
}
