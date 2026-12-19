import { db } from '@/db'
import { words, sentences, lessonItems, lessons } from '@/db/schema'
import { eq, lte, lt, inArray } from 'drizzle-orm'
import { getDueWords } from '@/lib/session'

// Транскрипция русскими буквами показывается только во флешкартах урока,
// в самих упражнениях её нет.

export type Exercise =
	| {
			id: string
			type: 'translate'
			wordId: number
			promptAr: string
			promptArPlain: string
			options: string[]
			answer: string
	  }
	| {
			id: string
			type: 'fill_gap'
			sentenceId: number
			arWithGap: string
			ru: string
			options: string[]
			answer: string
	  }
	| {
			id: string
			type: 'match_pairs'
			pairs: {
				wordId: number
				ar: string
				arPlain: string
				ru: string
			}[]
	  }
	| {
			id: string
			type: 'choose_spelling'
			wordId: number
			promptRu: string
			options: string[]
			answer: string
	  }
	| {
			id: string
			type: 'build_sentence'
			sentenceId: number
			ru: string
			blocks: string[]
			answer: string
	  }

// Перемешать массив (Fisher–Yates)
function shuffle<T>(arr: T[]): T[] {
	const a = [...arr]
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1))
		;[a[i], a[j]] = [a[j], a[i]]
	}
	return a
}

// Собрать варианты ответа: правильный + дистракторы из пула
function buildOptions(answer: string, pool: string[], count: number): string[] {
	const unique = [...new Set(pool.filter(p => p !== answer))]
	const picked = shuffle(unique).slice(0, count - 1)
	return shuffle([answer, ...picked])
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

	// Уроки-заглушки (без упражнений) не открываются
	if (items.length === 0) return null

	const allWords = await db.select().from(words)
	const allSentences = await db.select().from(sentences)

	const wordById = new Map(allWords.map(w => [w.id, w]))
	const sentenceById = new Map(allSentences.map(s => [s.id, s]))

	// Варианты ответов берём только из уже пройденного: слова и фразы,
	// которые встречались в уроках до текущего включительно.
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
	// Для «заполни пропуск» — отдельные слова уже знакомых фраз
	const knownTokens = new Set<string>()
	for (const w of taughtWords) {
		for (const t of w.ar.split(' ')) knownTokens.add(t.trim())
	}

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
	const reviewItemWordIds = new Set(
		[...currentWordIds].filter(id => !newWordIds.has(id))
	)

	const exercises: Exercise[] = []
	const matchWords: {
		wordId: number
		ar: string
		arPlain: string
		ru: string
	}[] = []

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
					promptArPlain: w.arPlain,
					options: buildOptions(
						w.ru,
						taughtWords.map(x => x.ru),
						4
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
						taughtWords.map(x => x.ar),
						3
					),
					answer: w.ar
				})
				break
			}
			case 'fill_gap': {
				if (!s) break
				exercises.push({
					id: `g-${item.id}`,
					type: 'fill_gap',
					sentenceId: s.id,
					arWithGap: s.arWithGap,
					ru: s.ru,
					options: buildOptions(
						s.answer,
						[...knownTokens].filter(t => !s.arWithGap.includes(t)),
						4
					),
					answer: s.answer
				})
				break
			}
			case 'build_sentence': {
				if (!s) break
				const blocks = JSON.parse(s.blocks) as string[]
				// Правильный ответ — вся фраза из блоков в исходном порядке,
				// а не s.answer (это одно слово для заполнения пропуска).
				const answer = blocks.join(' ')
				exercises.push({
					id: `b-${item.id}`,
					type: 'build_sentence',
					sentenceId: s.id,
					ru: s.ru,
					blocks: shuffle(blocks),
					answer
				})
				break
			}
			case 'match_pairs': {
				if (!w || !newWordIds.has(w.id)) break
				matchWords.push({
					wordId: w.id,
					ar: w.ar,
					arPlain: w.arPlain,
					ru: w.ru
				})
				break
			}
		}
	}

	// Пары собираем одним упражнением (до 5 слов)
	if (matchWords.length > 0) {
		exercises.push({
			id: 'm-pairs',
			type: 'match_pairs',
			pairs: matchWords.slice(0, 5)
		})
	}

	// Повторение по кривой забывания: слова, которые пора вспомнить.
	// Ставим их ПЕРЕД новыми упражнениями; просроченные идут первыми (как в Anki).
	// Чередуем типы, чтобы не заучивать ответ по форме упражнения.
	if (deviceId) {
		const dueWords = (await getDueWords(deviceId, lesson.orderNum, 2)).filter(
			w => !newWordIds.has(w.id) && !reviewItemWordIds.has(w.id)
		)
		const reviewExercises: Exercise[] = dueWords.map((w, i) =>
			i % 2 === 0
				? {
						id: `r-t-${w.id}`,
						type: 'translate' as const,
						wordId: w.id,
						promptAr: w.ar,
						promptArPlain: w.arPlain,
						options: buildOptions(
							w.ru,
							taughtWords.map(x => x.ru),
							4
						),
						answer: w.ru
					}
				: {
						id: `r-s-${w.id}`,
						type: 'choose_spelling' as const,
						wordId: w.id,
						promptRu: w.ru,
						options: buildOptions(
							w.ar,
							taughtWords.map(x => x.ar),
							3
						),
						answer: w.ar
					}
		)
		exercises.unshift(...reviewExercises)
	}

	// Флешкарты: уникальные слова урока (знакомство перед упражнениями).
	// Сначала простые короткие слова, фразы — позже.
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
	const cards = [...cardMap.values()].sort((a, b) => {
		const aw = a.ru.trim().split(/\s+/).length
		const bw = b.ru.trim().split(/\s+/).length
		if (aw !== bw) return aw - bw // простые слова раньше фраз
		return a.ru.length - b.ru.length
	})

	return { lesson, exercises, cards }
}
