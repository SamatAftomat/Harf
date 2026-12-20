import { db } from '../src/db'
import { lessons, lessonItems, words } from '../src/db/schema'
import { asc, eq, lt } from 'drizzle-orm'
import { buildLesson, type Exercise } from '../src/lib/exercises'

type WordRow = typeof words.$inferSelect
const errors: string[] = []

function fail(message: string) {
	errors.push(message)
}

function exerciseWordIds(exercise: Exercise): number[] {
	if ('wordId' in exercise) return [exercise.wordId]
	if (exercise.type === 'match_pairs') return exercise.pairs.map(pair => pair.wordId)
	return [exercise.targetWordId]
}

function isReview(exercise: Exercise, newIds: Set<number>) {
	return exerciseWordIds(exercise).every(id => !newIds.has(id))
}

async function main() {
	const allWords = await db.select().from(words)
	const wordById = new Map(allWords.map(word => [word.id, word]))
	const allLessons = await db.select().from(lessons).orderBy(asc(lessons.orderNum))

	for (const lesson of allLessons.filter(row => row.topic !== 'upcoming')) {
		const items = await db
			.select()
			.from(lessonItems)
			.where(eq(lessonItems.lessonId, lesson.id))
			.orderBy(lessonItems.orderInLesson, lessonItems.id)
		const previous = await db
			.select({ wordId: lessonItems.wordId })
			.from(lessonItems)
			.innerJoin(lessons, eq(lessonItems.lessonId, lessons.id))
			.where(lt(lessons.orderNum, lesson.orderNum))
		const previousIds = new Set(previous.map(row => row.wordId).filter((id): id is number => id !== null))
		const currentIds = new Set(items.map(item => item.wordId).filter((id): id is number => id !== null))
		const newIds = new Set([...currentIds].filter(id => !previousIds.has(id)))
		const reviewIds = new Set([...currentIds].filter(id => !newIds.has(id)))
		const regularItems = items.filter(item => item.exerciseType !== 'match_pairs')
		const pairItems = items.filter(item => item.exerciseType === 'match_pairs')
		const data = await buildLesson(lesson.id)
		if (!data) {
			fail(`${lesson.title}: buildLesson вернул null`)
			continue
		}

		const expected = newIds.size + Math.min(4, reviewIds.size) + 1
		if (data.exercises.length !== expected) fail(`${lesson.title}: exercises ${data.exercises.length}, ожидалось ${expected}`)
		if (data.exercises[0]?.type === 'match_pairs') fail(`${lesson.title}: первое упражнение — pairs`)
		if (data.exercises.at(-1)?.type !== 'match_pairs') fail(`${lesson.title}: последнее упражнение не pairs`)
		if (pairItems.length > 5) fail(`${lesson.title}: pairs содержит ${pairItems.length} строк`)
		const pairNewCount = pairItems.filter(item => item.wordId !== null && newIds.has(item.wordId)).length
		const pairReviewCount = pairItems.filter(item => item.wordId !== null && reviewIds.has(item.wordId)).length
		if (pairNewCount > 3 || pairReviewCount > 2) fail(`${lesson.title}: pairs должны содержать максимум 3 новых и 2 review`)
		if (data.cards.some(card => !newIds.has(card.wordId))) fail(`${lesson.title}: в cards есть старое слово`)

		const regular = data.exercises.filter(exercise => exercise.type !== 'match_pairs')
		const targetCounts = new Map<number, number>()
		for (const exercise of regular) {
			for (const id of exerciseWordIds(exercise)) targetCounts.set(id, (targetCounts.get(id) ?? 0) + 1)
		}
		for (const id of newIds) if ((targetCounts.get(id) ?? 0) !== 1) fail(`${lesson.title}: новое слово ${id} целится ${targetCounts.get(id) ?? 0} раз`)
		for (const id of reviewIds) if ((targetCounts.get(id) ?? 0) !== 1) fail(`${lesson.title}: review слово ${id} целится ${targetCounts.get(id) ?? 0} раз`)

		for (let index = 1; index < regular.length; index++) {
			const previousExercise = regular[index - 1]
			const currentExercise = regular[index]
			if (isReview(previousExercise, newIds) && isReview(currentExercise, newIds)) fail(`${lesson.title}: два review подряд на ${index}`)
			if (exerciseWordIds(previousExercise)[0] === exerciseWordIds(currentExercise)[0]) fail(`${lesson.title}: одно target подряд на ${index}`)
			const beforePrevious = regular[index - 2]
			if (beforePrevious?.type === previousExercise.type && previousExercise.type === currentExercise.type) {
				fail(`${lesson.title}: больше двух упражнений типа ${currentExercise.type} подряд`)
			}
		}

		for (const exercise of regular) {
			if (exercise.type !== 'translate' && exercise.type !== 'choose_spelling') continue
			const answer = exercise.type === 'translate' ? exercise.answer : exercise.answer
			const allowed = new Set(allWords.filter(word => !newIds.has(word.id)).map(word => exercise.type === 'translate' ? word.ru : word.ar))
			for (const option of exercise.options) if (option !== answer && !allowed.has(option)) fail(`${lesson.title}: новый distractor «${option}»`)
		}

		if (regularItems.length !== newIds.size + reviewIds.size) fail(`${lesson.title}: строк regular ${regularItems.length}`)
		if (wordById.size > 0 && currentIds.size > 12) fail(`${lesson.title}: уникальных слов ${currentIds.size}`)
	}

	if (errors.length) {
		console.error(`Структура уроков не прошла: ${errors.length} ошибок`)
		for (const error of errors) console.error(`- ${error}`)
		process.exitCode = 1
	} else {
		console.log(`Структура уроков в порядке: ${allLessons.filter(row => row.topic !== 'upcoming').length} уроков`)
	}
}

main().catch(error => {
	console.error(error)
	process.exitCode = 1
})
