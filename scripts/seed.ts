import { db } from '../src/db'
import {
	words,
	sentences,
	lessons,
	lessonItems,
	userProgress,
	userStats
} from '../src/db/schema'
import { eq } from 'drizzle-orm'
import wordsData from '../content/words-a1.json'
import sentencesData from '../content/sentences-a1.json'
import helpersData from '../content/helpers-a1.json'
import namesData from '../content/names.json'

// Наполнение уроков из JSON-контента.
// 5 тем (знакомство, вежливость, числа, семья, дом) → короткие уроки,
// остальные уроки до 80 — заглушки «Скоро» (без упражнений).
// Повторение идёт по расписанию с растущими интервалами уроков.

const TOPICS: { slug: string; titles: string[] }[] = [
	{
		slug: 'greetings',
		titles: ['Знакомство · 1', 'Знакомство · 2', 'Знакомство · 3']
	},
	{
		slug: 'polite',
		titles: ['Вежливость · 1', 'Вежливость · 2', 'Вежливость · 3', 'Вежливость · 4']
	},
	{
		slug: 'numbers',
		titles: ['Числа · 1', 'Числа · 2', 'Числа · 3', 'Числа · 4']
	},
	{
		slug: 'family',
		titles: ['Семья · 1', 'Семья · 2', 'Семья · 3', 'Семья · 4']
	},
	{
		slug: 'home',
		titles: ['Дом · 1', 'Дом · 2', 'Дом · 3', 'Дом · 4']
	}
]

const TOTAL_LESSONS = 80
const TOPIC_ORDER = new Map(TOPICS.map((topic, index) => [topic.slug, index]))
const REVIEW_OFFSETS = [1, 3, 6, 10, 15]
const MAX_SCHEDULED_REVIEWS = 5

// Делим массив на k частей (первые части чуть крупнее не нужны —
// делим равномерно, остаток в последние части).
function chunk<T>(arr: T[], size: number): T[][] {
	const res: T[][] = []
	for (let i = 0; i < arr.length; i += size) res.push(arr.slice(i, i + size))
	return res
}

type PlannedExerciseItem = {
	row: typeof lessonItems.$inferInsert
	targetId: number
	isReview: boolean
}

function orderExerciseItems(targets: PlannedExerciseItem[], reviews: PlannedExerciseItem[]) {
	const ordered: PlannedExerciseItem[] = []
	const search = (remainingTargets: PlannedExerciseItem[], remainingReviews: PlannedExerciseItem[]): boolean => {
		if (remainingTargets.length === 0 && remainingReviews.length === 0) return true
		const previous = ordered.at(-1)
		const candidates = [...remainingTargets, ...remainingReviews]
		for (const candidate of candidates) {
			if (previous && previous.row.exerciseType === candidate.row.exerciseType) continue
			if (previous?.isReview && candidate.isReview) continue
			if (previous?.targetId === candidate.targetId) continue
			ordered.push(candidate)
			const nextTargets = remainingTargets.filter(item => item !== candidate)
			const nextReviews = remainingReviews.filter(item => item !== candidate)
			if (search(nextTargets, nextReviews)) return true
			ordered.pop()
		}
		return false
	}
	if (targets.length === 0) return reviews.map(item => item.row)
	const firstTarget = targets[0]
	ordered.push(firstTarget)
	const possible = search(targets.slice(1), reviews)
	return possible ? ordered.map(item => item.row) : [...targets, ...reviews].map(item => item.row)
}

function normalizeToken(value: string) {
	return value
		.normalize('NFD')
		.replace(/[\u064B-\u065F\u0670\u0640]/g, '')
		.replace(/[؟،,.!?]/g, '')
		.trim()
}

function sentenceUsesKnownTokens(sentence: { blocks: string | string[] }, knownTokens: Set<string>) {
	const blocks = typeof sentence.blocks === 'string' ? (JSON.parse(sentence.blocks) as string[]) : sentence.blocks
	return blocks.every(block =>
		block.split(/\s+/).every(token => knownTokens.has(normalizeToken(token)))
	)
}

async function main() {
	console.log('Снапшот старого прогресса...')
	const oldStats = await db.select().from(userStats)
	const oldProgress = await db.select().from(userProgress)
	const oldLessons = await db.select().from(lessons)
	const oldIdToOrder = new Map(oldLessons.map(l => [l.id, l.orderNum]))
	const oldWords = await db.select().from(words)
	const oldIdToAr = new Map(oldWords.map(w => [w.id, w.ar]))

	console.log('Чищу таблицы контента...')
	await db.delete(lessonItems)
	await db.delete(lessons)
	await db.delete(sentences)
	await db.delete(words)

	console.log('Вставляю слова...')
	const insertedWords = []
	for (const w of wordsData as any[]) {
		const rows = await db
			.insert(words)
			.values({
				ar: w.ar,
				arPlain: w.ar_plain,
				ru: w.ru,
				tr: w.transcription ?? null,
				level: w.level,
				topic: w.topic,
				pos: w.pos,
				source: w.source
			})
			.returning()
		insertedWords.push({ ...rows[0], lesson: (w as any).lesson })
	}

	console.log('Вставляю предложения...')
	const insertedSentences = []
	for (const s of sentencesData as any[]) {
		const rows = await db
			.insert(sentences)
			.values({
				level: s.level,
				topic: s.topic,
				arWithGap: s.arWithGap,
				ru: s.ru,
				tr: s.tr ?? null,
				answer: s.answer,
				blocks: JSON.stringify(s.blocks)
			})
			.returning()
		insertedSentences.push({ ...rows[0], lesson: (s as any).lesson, exercise: (s as any).exercise })
	}

	console.log('Собираю уроки...')
	let orderNum = 1
	let contentLessons = 0
	const taughtTokens = new Set<string>()
	for (const name of [...namesData.male, ...namesData.female]) {
		for (const token of name.plain.split(/\s+/)) taughtTokens.add(normalizeToken(token))
	}
	const helperTokensByFirstTopic = new Map<number, string[]>()
	const scheduledReviews = new Map<number, { id: number; dueOrder: number; topic: string }[]>()
	for (const helper of helpersData as any[]) {
		for (const token of helper.ar_plain.split(/\s+/).map(normalizeToken)) {
			const firstTopic = Math.min(
				...insertedSentences
					.filter(sentence => {
						const blocks = JSON.parse(sentence.blocks) as string[]
						return blocks.some(block => normalizeToken(block) === token)
					})
					.map(sentence => TOPIC_ORDER.get(sentence.topic) ?? TOPICS.length)
			)
			if (Number.isFinite(firstTopic)) {
				helperTokensByFirstTopic.set(firstTopic, [
					...(helperTokensByFirstTopic.get(firstTopic) ?? []),
					token
				])
			}
		}
	}

	for (const topic of TOPICS) {
		const topicWords = insertedWords.filter(w => w.topic === topic.slug)
		const topicSentences = insertedSentences.filter(s => s.topic === topic.slug)
		const lessonNumbers = [...new Set(topicWords.map(w => w.lesson).filter((n): n is number => typeof n === 'number'))].sort(
			(a, b) => a - b
		)
		const wordChunks = lessonNumbers.length > 0
			? lessonNumbers.map(n => topicWords.filter(w => w.lesson === n))
			: chunk(topicWords, 6)
		const lessonCount = wordChunks.length
		const topicIndex = TOPIC_ORDER.get(topic.slug) ?? 0
		for (const [firstTopic, tokens] of helperTokensByFirstTopic) {
			if (firstTopic <= topicIndex) tokens.forEach(token => taughtTokens.add(token))
		}

		for (let li = 0; li < lessonCount; li++) {
			const newWords = wordChunks[li] ?? []
			const availableTokens = new Set(taughtTokens)
			for (const w of newWords) {
				for (const token of w.arPlain.split(/\s+/)) {
					const normalized = normalizeToken(token)
					availableTokens.add(normalized)
					taughtTokens.add(normalized)
				}
			}
			const lessonRows = await db
				.insert(lessons)
				.values({
					level: 'A1',
					orderNum,
					type: 'new',
				title: topic.titles[li] ?? `${topic.titles[topic.titles.length - 1]} · ${li + 1}`,
					topic: topic.slug
				})
				.returning()
			const lesson = lessonRows[0]
			const currentLessonOrder = lesson.orderNum
			orderNum++
			contentLessons++

			const targetItems: PlannedExerciseItem[] = []
			const reviewItems: PlannedExerciseItem[] = []
			const addWord = (wordId: number, type: string, isReview: boolean) => {
				const planned: PlannedExerciseItem = { targetId: wordId, isReview, row: {
					lessonId: lesson.id,
					wordId,
					sentenceId: null,
					exerciseType: type
				} }
				;(isReview ? reviewItems : targetItems).push(planned)
			}

			// Плановые повторы: следующий урок, затем через 2, 3, 4 и 5 уроков.
			// Повтор не становится карточкой: buildLesson отличает его от новых слов.
			const dueReviews = (scheduledReviews.get(currentLessonOrder) ?? [])
				.filter(entry => entry.topic === topic.slug)
				.sort((a, b) => a.dueOrder - b.dueOrder)
				.filter((entry, index, entries) => entries.findIndex(item => item.id === entry.id) === index)
				.slice(0, MAX_SCHEDULED_REVIEWS)
			const reviewWordIds = dueReviews.map(review => review.id)
			const pairWordIds = [...newWords.slice(0, 3).map(w => w.id), ...reviewWordIds.slice(0, 2)]
			const usedSentences = new Set<number>()
			for (const [index, w] of newWords.entries()) {
				const tokens = new Set(w.arPlain.split(/\s+/).map(normalizeToken))
				const targetExercise = index % 2 === 0 ? 'build_sentence' : 'fill_gap'
				const sentence = topicSentences.find(s => {
					if (s.lesson !== li + 1 || usedSentences.has(s.id)) return false
					const blocks = typeof s.blocks === 'string' ? JSON.parse(s.blocks) as string[] : s.blocks
					const containsWholeTarget = [...tokens].every(token =>
						blocks.some(block => block.split(/\s+/).some(part => normalizeToken(part) === token))
					)
					if (!containsWholeTarget) return false
					return s.exercise === targetExercise &&
						(targetExercise === 'build_sentence' || normalizeToken(s.answer).split(/\s+/).some(token => tokens.has(token)))
				})
				if ((w.pos === 'phrase' || w.pos === 'verb') && w.ar.split(/\s+/).length > 1 && sentence) {
					usedSentences.add(sentence.id)
					targetItems.push({ targetId: w.id, isReview: false, row: {
						lessonId: lesson.id,
						wordId: w.id,
						sentenceId: sentence.id,
						exerciseType: sentence.exercise ?? (index % 2 === 0 ? 'build_sentence' : 'fill_gap')
					} })
				} else if ((w.pos === 'phrase' || w.pos === 'verb') && w.ar.split(/\s+/).length > 1) {
					const phraseTokens = w.ar.split(/\s+/)
					const gapToken = phraseTokens.at(-1)!
					const gapAnswer = normalizeToken(gapToken)
					const gapText = phraseTokens.slice(0, -1).join(' ') + (phraseTokens.length > 1 ? ' ' : '') + '___'
					const [created] = await db.insert(sentences).values({
						level: w.level,
						topic: w.topic,
						arWithGap: targetExercise === 'fill_gap' ? gapText : w.ar,
						ru: w.ru,
						tr: w.tr,
						answer: targetExercise === 'fill_gap' ? gapAnswer : w.ar,
						blocks: JSON.stringify(phraseTokens)
					}).returning()
					targetItems.push({
						targetId: w.id,
						isReview: false,
						row: {
							lessonId: lesson.id,
							wordId: w.id,
							sentenceId: created.id,
							exerciseType: targetExercise
						}
					})
				} else {
					addWord(w.id, index % 2 === 0 ? 'translate' : 'choose_spelling', false)
				}
			}
			for (const [index, review] of dueReviews.entries()) {
				addWord(review.id, index % 2 === 0 ? 'translate' : 'choose_spelling', true)
			}
			const items = orderExerciseItems(targetItems, reviewItems)
			for (const wordId of pairWordIds) items.push({
				lessonId: lesson.id,
				wordId,
				sentenceId: null,
				exerciseType: 'match_pairs'
			})

			// Регистрируем следующие интервалы для новых слов текущего урока.
			for (const w of newWords) {
				for (const offset of REVIEW_OFFSETS) {
					const targetOrder = currentLessonOrder + offset
					const entries = scheduledReviews.get(targetOrder) ?? []
					entries.push({ id: w.id, dueOrder: targetOrder, topic: topic.slug })
					scheduledReviews.set(targetOrder, entries)
				}
			}

			if (items.length > 0) {
				await db.insert(lessonItems).values(items)
			}
		}
	}

	// Уроки-заглушки: без упражнений, на карте показываются как «Скоро»
	for (; orderNum <= TOTAL_LESSONS; orderNum++) {
		await db.insert(lessons).values({
			level: 'A1',
			orderNum,
			type: 'new',
			title: `Урок ${orderNum}`,
			topic: 'upcoming'
		})
	}

	console.log('Восстанавливаю прогресс...')
	const newLessons = await db.select().from(lessons)
	const orderToNewId = new Map(newLessons.map(l => [l.orderNum, l.id]))
	const arToNewId = new Map(insertedWords.map(w => [w.ar, w.id]))

	// Пройденные уроки — по номеру, а не по старому id
	for (const s of oldStats) {
		const oldDone: number[] = JSON.parse(s.completedLessons)
		const newDone = oldDone
			.map(id => orderToNewId.get(oldIdToOrder.get(id) ?? -1))
			.filter((id): id is number => !!id)
		await db
			.update(userStats)
			.set({ completedLessons: JSON.stringify([...new Set(newDone)]) })
			.where(eq(userStats.id, s.id))
	}

	// Прогресс слов — по арабскому написанию
	for (const p of oldProgress) {
		const ar = oldIdToAr.get(p.wordId)
		const newWordId = ar ? arToNewId.get(ar) : undefined
		if (newWordId) {
			await db
				.update(userProgress)
				.set({ wordId: newWordId })
				.where(eq(userProgress.id, p.id))
		}
	}

	console.log(
		`Готово. ${insertedWords.length} слов, ${insertedSentences.length} предложений, ${contentLessons} уроков с контентом, ${TOTAL_LESSONS} уроков всего.`
	)
}

main()
	.then(() => process.exit(0))
	.catch(e => {
		console.error(e)
		process.exit(1)
	})
