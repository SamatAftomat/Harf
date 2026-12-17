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

// Наполнение уроков из JSON-контента.
// 5 тем (приветствие, вежливость, числа, семья, дом) → 15 уроков с контентом,
// остальные уроки до 80 — заглушки «Скоро» (без упражнений).
// Спираль: каждый урок также повторяет 2–3 слова предыдущего урока темы.

const TOPICS: { slug: string; titles: string[] }[] = [
	{
		slug: 'greetings',
		titles: ['Приветствие · 1', 'Приветствие · 2', 'Знакомство']
	},
	{
		slug: 'polite',
		titles: ['Вежливость · 1', 'Вежливость · 2', 'Вежливость · 3']
	},
	{
		slug: 'numbers',
		titles: ['Числа · 1', 'Числа · 2', 'Числа · 3']
	},
	{
		slug: 'family',
		titles: ['Семья · 1', 'Семья · 2', 'Семья · 3']
	},
	{ slug: 'home', titles: ['Дом · 1', 'Дом · 2', 'Дом · 3'] }
]

const TOTAL_LESSONS = 80

// Делим массив на k частей (первые части чуть крупнее не нужны —
// делим равномерно, остаток в последние части).
function chunk<T>(arr: T[], k: number): T[][] {
	const size = Math.ceil(arr.length / k)
	const res: T[][] = []
	for (let i = 0; i < arr.length; i += size) res.push(arr.slice(i, i + size))
	return res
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
		insertedWords.push(rows[0])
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
		insertedSentences.push(rows[0])
	}

	console.log('Собираю уроки...')
	let orderNum = 1
	let contentLessons = 0

	for (const topic of TOPICS) {
		const topicWords = insertedWords.filter(w => w.topic === topic.slug)
		const topicSentences = insertedSentences.filter(s => s.topic === topic.slug)
		const wordChunks = chunk(topicWords, topic.titles.length)

		for (let li = 0; li < topic.titles.length; li++) {
			const lessonRows = await db
				.insert(lessons)
				.values({
					level: 'A1',
					orderNum,
					type: 'new',
					title: topic.titles[li],
					topic: topic.slug
				})
				.returning()
			const lesson = lessonRows[0]
			orderNum++
			contentLessons++

			const newWords = wordChunks[li] ?? []
			const prevWords = li > 0 ? (wordChunks[li - 1] ?? []) : []
			const items: (typeof lessonItems.$inferInsert)[] = []
			const addWord = (wordId: number, type: string) =>
				items.push({
					lessonId: lesson.id,
					wordId,
					sentenceId: null,
					exerciseType: type
				})

			// Новые слова: до 5 — в «соедини пары», остальные — в перевод/написание
			for (const w of newWords.slice(0, 5)) addWord(w.id, 'match_pairs')
			for (const w of newWords.slice(5, 7)) addWord(w.id, 'translate')
			if (newWords.length <= 5) {
				if (newWords[0]) addWord(newWords[0].id, 'choose_spelling')
			} else if (newWords[7]) {
				addWord(newWords[7].id, 'choose_spelling')
			}

			// Спираль: 2–3 слова предыдущего урока, чередуем типы
			prevWords.slice(0, 3).forEach((w, i) => {
				addWord(w.id, i % 2 === 0 ? 'translate' : 'choose_spelling')
			})

			// Два предложения на урок: пропуск + сборка фразы
			const fillSentence = topicSentences[li * 2]
			const buildSentence = topicSentences[li * 2 + 1]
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
