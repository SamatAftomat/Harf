export type LessonWord = {
	id: number
	ar: string
	arPlain: string
	ru: string
	topic: string
	pos: string
	lesson?: number
}

export type LessonSentence = {
	id: number
	topic: string
	arWithGap: string
	blocks: string[] | string
	lesson?: number
	exercise?: 'fill_gap' | 'build_sentence'
}

export type PlannedItem = {
	wordId: number | null
	sentenceId: number | null
	exerciseType: 'translate' | 'choose_spelling' | 'fill_gap' | 'build_sentence' | 'match_pairs'
	orderInLesson: number
}

export type LessonPlan = {
	items: PlannedItem[]
	newWordIds: number[]
	reviewWordIds: number[]
}

type PlannedTarget = {
	kind: 'new' | 'review'
	word: LessonWord
	type: 'translate' | 'choose_spelling' | 'fill_gap' | 'build_sentence'
	sentenceId: number | null
}

const REVIEW_COUNT = 4

function normalized(value: string) {
	return value
		.normalize('NFD')
		.replace(/[\u064B-\u065F\u0670\u0640]/g, '')
		.replace(/[؟،,.!?]/g, '')
		.trim()
}

function sentenceContainsWord(sentence: LessonSentence, word: LessonWord) {
	const blocks = typeof sentence.blocks === 'string' ? JSON.parse(sentence.blocks) as string[] : sentence.blocks
	const sentenceText = blocks.map(normalized).join(' ')
	const wordTokens = word.arPlain.split(/\s+/).map(normalized).filter(Boolean)
	return wordTokens.length > 0 && wordTokens.every(token => sentenceText.includes(token))
}

function sentenceContainsAnyWord(sentence: LessonSentence, words: LessonWord[]) {
	return words.some(word => sentenceContainsWord(sentence, word))
}

function isSentenceWord(word: LessonWord) {
	return word.pos === 'phrase' || word.pos === 'verb'
}

function targetType(
	word: LessonWord,
	sentences: LessonSentence[],
	usedSentenceIds: Set<number>
) {
	if (isSentenceWord(word)) {
		const sentence = sentences.find(
			s =>
				!usedSentenceIds.has(s.id) &&
				(s.lesson === undefined || s.lesson === word.lesson) &&
				sentenceContainsWord(s, word)
		)
		if (sentence) {
			usedSentenceIds.add(sentence.id)
			return {
				type: sentence.exercise === 'build_sentence' ? ('build_sentence' as const) : ('fill_gap' as const),
				sentenceId: sentence.id
			}
		}
	}
	return { type: 'translate' as const, sentenceId: null }
}

function sortOldWords(words: LessonWord[], currentTopic: string, previousLessonWordIds: Set<number>) {
	return words
		.filter(word => !previousLessonWordIds.has(word.id))
		.sort((a, b) => {
			const topicRank = Number(b.topic === currentTopic) - Number(a.topic === currentTopic)
			if (topicRank !== 0) return topicRank
			return (a.lesson ?? 0) - (b.lesson ?? 0) || a.id - b.id
		})
}

// Четыре старых слова: сначала связанная тема, затем самые ранние введённые.
// Запрет слов из урока N-1 передаётся через previousLessonWordIds.
export function pickReviewWords(
	allWords: LessonWord[],
	introducedWordIds: Set<number>,
	currentTopic: string,
	previousLessonWordIds: Set<number>
) {
	return sortOldWords(
		allWords.filter(word => introducedWordIds.has(word.id)),
		currentTopic,
		previousLessonWordIds
	).slice(0, REVIEW_COUNT)
}

function chooseType(
	word: LessonWord,
	sentences: LessonSentence[],
	usedSentenceIds: Set<number>,
	preferSpelling: boolean
) {
	const target = targetType(word, sentences, usedSentenceIds)
	if (target.sentenceId !== null) return target
	return {
		type: preferSpelling ? ('choose_spelling' as const) : ('translate' as const),
		sentenceId: null
	}
}

function findReviewSentence(
	word: LessonWord,
	newWords: LessonWord[],
	sentences: LessonSentence[],
	usedSentenceIds: Set<number>,
	exercise: 'fill_gap' | 'build_sentence'
) {
	return sentences.find(
		s =>
			!usedSentenceIds.has(s.id) &&
			s.exercise === exercise &&
			sentenceContainsWord(s, word) &&
			sentenceContainsAnyWord(s, newWords)
	)
}

function orderTargets(targets: PlannedTarget[], reviews: PlannedTarget[]) {
	const pool = [...targets, ...reviews]
	const result: PlannedTarget[] = []

	function search() {
		if (result.length === pool.length) return true
		const candidates = pool
			.filter(item => !result.includes(item))
			.filter(item => result.length > 0 || item.kind === 'new')
			.filter(item => {
				const previous = result[result.length - 1]
				if (!previous) return true
				if (previous.kind === 'review' && item.kind === 'review') return false
				if (previous.word.id === item.word.id) return false
				const beforePrevious = result[result.length - 2]
				if (beforePrevious && beforePrevious.type === previous.type && previous.type === item.type) return false
				return true
			})

		// Сначала ставим другой тип и другой класс слова, чтобы поиск
		// сохранял чередование даже при одинаковых типах в пуле.
		candidates.sort((a, b) => {
			const previous = result[result.length - 1]
			if (!previous) return Number(b.kind === 'new') - Number(a.kind === 'new')
			return (
				Number(a.kind !== previous.kind) - Number(b.kind !== previous.kind) ||
				Number(a.type !== previous.type) - Number(b.type !== previous.type)
			)
		})

		for (const item of candidates) {
			result.push(item)
			if (search()) return true
			result.pop()
		}
		return false
	}

	if (search()) return result

	// Теоретический fallback для набора, где строгая последовательность
	// невозможна из-за одинаковых типов. Основные темы проходят поиск выше.
	return [...targets, ...reviews]
}

export function buildLessonPlan(
	newWords: LessonWord[],
	oldWords: LessonWord[],
	currentTopic: string,
	previousLessonWordIds: Set<number>,
	lessonSentences: LessonSentence[]
): LessonPlan {
	const introducedWordIds = new Set(oldWords.map(word => word.id))
	const reviewWords = pickReviewWords(oldWords, introducedWordIds, currentTopic, previousLessonWordIds)
	const usedSentenceIds = new Set<number>()

	const newTargets = newWords.map((word, index) => {
		const target = chooseType(word, lessonSentences, usedSentenceIds, index % 2 === 1)
		return { kind: 'new' as const, word, ...target }
	})

	const reviewTargets = reviewWords.map((word, index) => {
		const requested = index === 0 ? 'translate' : index === 1 ? 'choose_spelling' : index === 2 ? 'fill_gap' : 'build_sentence'
		if (requested === 'fill_gap' || requested === 'build_sentence') {
			const sentence =
				findReviewSentence(word, newWords, lessonSentences, usedSentenceIds, requested) ??
				lessonSentences.find(
					s =>
						!usedSentenceIds.has(s.id) &&
						s.exercise === requested &&
						sentenceContainsWord(s, word)
				)
			if (sentence) {
				usedSentenceIds.add(sentence.id)
				return { kind: 'review' as const, word, type: requested, sentenceId: sentence.id }
			}
		}
		return {
			kind: 'review' as const,
			word,
			type: requested === 'choose_spelling' ? ('choose_spelling' as const) : ('translate' as const),
			sentenceId: null
		}
	})

	const targets: PlannedTarget[] = newTargets
	const reviews: PlannedTarget[] = reviewTargets as PlannedTarget[]
	const ordered = orderTargets(targets, reviews)

	const items: PlannedItem[] = ordered.map((item, index) => ({
		wordId: item.word.id,
		sentenceId: item.sentenceId,
		exerciseType: item.type,
		orderInLesson: index + 1
	}))

	const pairWords = [...newWords.slice(0, 3), ...reviewWords.slice(0, 2)]
	const pairOrder = items.length + 1
	for (const word of pairWords) {
		items.push({ wordId: word.id, sentenceId: null, exerciseType: 'match_pairs', orderInLesson: pairOrder })
	}

	return {
		items,
		newWordIds: newWords.map(word => word.id),
		reviewWordIds: reviewWords.map(word => word.id)
	}
}
