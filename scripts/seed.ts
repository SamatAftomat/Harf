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
const MAX_SCHEDULED_REVIEWS = 2

// Делим массив на k частей (первые части чуть крупнее не нужны —
// делим равномерно, остаток в последние части).
function chunk<T>(arr: T[], size: number): T[][] {
	const res: T[][] = []
	for (let i = 0; i < arr.length; i += size) res.push(arr.slice(i, i + size))
	return res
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
	const scheduledReviews = new Map<number, { id: number; dueOrder: number }[]>()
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
		const hasPinnedSentences = topicSentences.some(s => s.lesson !== undefined)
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
			const availableSentences = topicSentences.filter(s => sentenceUsesKnownTokens(s, availableTokens))
			const pinnedSentences = topicSentences.filter(s => s.lesson === li + 1)
			const fillSentence =
				pinnedSentences.find(s => s.exercise === 'fill_gap') ??
				(!hasPinnedSentences ? availableSentences[li * 2] : undefined)
			const buildSentence =
				pinnedSentences.find(s => s.exercise === 'build_sentence') ??
				(!hasPinnedSentences ? availableSentences[li * 2 + 1] : undefined)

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

			const items: (typeof lessonItems.$inferInsert)[] = []
			const addWord = (wordId: number, type: string) =>
				items.push({
					lessonId: lesson.id,
					wordId,
					sentenceId: null,
					exerciseType: type
				})

			// До трёх новых карточечных слов: пары и один закрепляющий тип.
			for (const w of newWords) addWord(w.id, 'match_pairs')
			if (newWords[0]) addWord(newWords[0].id, 'translate')
			if (newWords[1]) addWord(newWords[1].id, 'choose_spelling')


			// Плановые повторы: следующий урок, затем через 2, 3, 4 и 5 уроков.
			// Повтор не становится карточкой: buildLesson отличает его от новых слов.
			const dueReviews = (scheduledReviews.get(currentLessonOrder) ?? [])
				.sort((a, b) => a.dueOrder - b.dueOrder)
				.filter((entry, index, entries) => entries.findIndex(item => item.id === entry.id) === index)
				.slice(0, MAX_SCHEDULED_REVIEWS)
			for (const [index, review] of dueReviews.entries()) {
				addWord(review.id, index % 2 === 0 ? 'translate' : 'choose_spelling')
			}

			// Регистрируем следующие интервалы для новых слов текущего урока.
			for (const w of newWords) {
				for (const offset of REVIEW_OFFSETS) {
					const targetOrder = currentLessonOrder + offset
					const entries = scheduledReviews.get(targetOrder) ?? []
					entries.push({ id: w.id, dueOrder: targetOrder })
					scheduledReviews.set(targetOrder, entries)
				}
			}

			// Два предложения на урок: пропуск + сборка фразы
			if (fillSentence) {
				items.push({
					lessonId: lesson.id,
					wordId: null,
					sentenceId: fillSentence.id,
					exerciseType: 'fill_gap'
				})
			}
			if (buildSentence) {
				items.push({
					lessonId: lesson.id,
					wordId: null,
					sentenceId: buildSentence.id,
					exerciseType: 'build_sentence'
				})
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
