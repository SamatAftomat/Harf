import { passages } from '../src/lib/readings'
import wordsData from '../content/words-a1.json'
import sentencesData from '../content/sentences-a1.json'
import contexts from '../content/contexts-a1.json'
import helpersData from '../content/helpers-a1.json'
import namesData from '../content/names.json'
import topicLinks from '../content/topic-links.json'
import type { LessonType } from '../src/lib/exercise-types'

export const TOPICS = [
	{ slug: 'greetings', title: 'Знакомство' },
	{ slug: 'polite', title: 'Вежливость' },
	{ slug: 'numbers', title: 'Числа и возраст' },
	{ slug: 'quran', title: 'Коран. Первые слова' },
	{ slug: 'home', title: 'Дом и место проживания' },
	{ slug: 'family', title: 'Семья' },
	{ slug: 'food', title: 'Еда и напитки' },
	{ slug: 'fatiha', title: 'Коран. Аль-Фатиха' },
	{ slug: 'colors', title: 'Цвета и описания' },
	{ slug: 'clothes', title: 'Одежда' },
	{ slug: 'shop', title: 'Магазин и покупки' },
	{ slug: 'ikhlas', title: 'Коран. Аль-Ихляс' },
	{ slug: 'weekdays', title: 'Время и дни недели' },
	{ slug: 'dialogues', title: 'Повседневные диалоги' }
] as const

export type IndividualType = 'translate' | 'choose_spelling' | 'fill_gap' | 'build_sentence'
export type ExerciseType = IndividualType | 'match_pairs'

type SourceWord = {
	ar: string; ar_plain: string; ru: string; transcription?: string; level: string
	topic: string; pos: string; source: string; lesson?: number
}
export type PlannedWord = SourceWord & { id: number; introducedAt: number }
export type PlannedSentence = {
	id: number; level: string; topic: string; arWithGap: string; ru: string
	tr?: string; answer: string; blocks: string[]; exercise?: 'fill_gap' | 'build_sentence'
}
export type PlannedExercise = {
	type: ExerciseType; wordIds: number[]; sentenceId?: number; orderInLesson: number
}
export type PlannedLesson = {
	orderNum: number; type: LessonType; title: string; topic: string; exercises: PlannedExercise[]
}
export type ContentPlan = { words: PlannedWord[]; sentences: PlannedSentence[]; lessons: PlannedLesson[] }

const individualTypes: IndividualType[] = ['translate', 'choose_spelling', 'fill_gap', 'build_sentence']
const links: Record<string, string[]> = topicLinks

export function normalizeToken(value: string) {
	return value.normalize('NFC').replace(/[\u064B-\u065F\u0670\u0640؟،,.!?…]/g, '').trim()
}

function displayTokens(value: string) {
	return value.trim().split(/\s+/).map(token => token.normalize('NFC').replace(/[؟،,.!?…]/g, '')).filter(Boolean)
}

function containsTokens(tokens: string[], target: string[]) {
	return tokens.some((_, index) => target.every((token, offset) => tokens[index + offset] === token))
}

const helperTokens = new Set([
	...helpersData.flatMap(helper => helper.ar_plain.split(/\s+/).map(normalizeToken)),
	...[...namesData.male, ...namesData.female].flatMap(name => name.plain.split(/\s+/).map(normalizeToken))
])

// Контекст для существительных: только простые, грамматически согласованные фразы.
const demonstratives: Record<string, string> = {
	'أب': 'هَذَا', 'أم': 'هَذِهِ', 'أخ': 'هَذَا', 'أخت': 'هَذِهِ',
	'والد': 'هَذَا', 'والدة': 'هَذِهِ', 'ابن': 'هَذَا', 'ابنة': 'هَذِهِ',
	'زوج': 'هَذَا', 'زوجة': 'هَذِهِ', 'عائلة': 'هَذِهِ', 'جد': 'هَذَا', 'جدة': 'هَذِهِ',
	'بيت': 'هَذَا', 'غرفة': 'هَذِهِ', 'باب': 'هَذَا', 'نافذة': 'هَذِهِ', 'مطبخ': 'هَذَا',
	'حمام': 'هَذَا', 'طاولة': 'هَذِهِ', 'كرسي': 'هَذَا', 'سرير': 'هَذَا', 'مفتاح': 'هَذَا'
}

const contextByTarget = new Map(contexts.map(context => [context.target, context]))

function canUseSentence(word: PlannedWord) {
	return contextByTarget.has(word.ar) || displayTokens(word.ar).length > 1 || Boolean(demonstratives[word.ar_plain])
}

export function sentenceUsesIntroducedWords(sentence: PlannedSentence, word: PlannedWord, words: PlannedWord[], order: number) {
	const tokens = sentence.blocks.flatMap(displayTokens)
	if (!containsTokens(tokens, displayTokens(word.ar))) return false
	const known = new Set([...helperTokens, ...words.filter(item => item.introducedAt <= order)
		.flatMap(item => item.ar_plain.split(/\s+/).map(normalizeToken))])
	// У знакомого слова в предложении может появиться определённый артикль.
	if (!tokens.every(token => {
		const plain = normalizeToken(token)
		return known.has(plain) || (plain.startsWith('ال') && known.has(plain.slice(2)))
	})) return false
	return !words.some(item => !passages(item.topic) && item.introducedAt > order && containsTokens(tokens, displayTokens(item.ar)))
}

function chooseSentence(plan: ContentPlan, word: PlannedWord, type: 'fill_gap' | 'build_sentence', order: number) {
	const existing = plan.sentences.find(sentence => {
		if (sentence.topic !== word.topic || sentence.exercise !== type) return false
		if (!sentenceUsesIntroducedWords(sentence, word, plan.words, order)) return false
		return type === 'build_sentence'
			? sentence.blocks.length > 1
			: sentence.arWithGap.split('___').length === 2 && containsTokens(displayTokens(word.ar), displayTokens(sentence.answer))
	})
	if (existing) return existing.id

	const context = contextByTarget.get(word.ar)
	const blocks = context ? context.ar.replace('*', word.ar).split(' ') : word.ar.trim().split(/\s+/)
	let ru = context?.ru ?? word.ru
	if (blocks.length === 1 && demonstratives[word.ar_plain]) {
		blocks.unshift(demonstratives[word.ar_plain])
		ru = `Это ${word.ru}.`
	}
	if (blocks.length < 2) throw new Error(`Нет предложения для «${word.ar}»`)
	const gapIndex = context ? context.ar.split(' ').findIndex(token => token.includes('*')) + word.ar.split(' ').length - 1 : blocks.length - 1
	const last = blocks[gapIndex]
	const tail = last.match(/[؟،,.!?…]+$/)?.[0] ?? ''
	const answer = displayTokens(last).join(' ')
	const sentence: PlannedSentence = {
		id: plan.sentences.length + 1, level: word.level, topic: word.topic, ru,
		arWithGap: type === 'fill_gap' ? blocks.map((block, index) => index === gapIndex ? `___${tail}` : block).join(' ') : blocks.join(' '),
		answer: type === 'fill_gap' ? answer : blocks.join(' '), blocks, exercise: type
	}
	if (!sentenceUsesIntroducedWords(sentence, word, plan.words, order)) {
		throw new Error(`Предложение содержит ещё не изученные слова: ${sentence.ru}`)
	}
	plan.sentences.push(sentence)
	return sentence.id
}

function addIndividual(plan: ContentPlan, lesson: PlannedLesson, word: PlannedWord, type: IndividualType) {
	const sentenceId = type === 'fill_gap' || type === 'build_sentence' ? chooseSentence(plan, word, type, lesson.orderNum) : undefined
	lesson.exercises.push({ type, wordIds: [word.id], sentenceId, orderInLesson: lesson.exercises.length + 1 })
}

function addPairs(lesson: PlannedLesson, words: PlannedWord[]) {
	lesson.exercises.push({ type: 'match_pairs', wordIds: words.map(word => word.id), orderInLesson: lesson.exercises.length + 1 })
}

function chooseType(lesson: PlannedLesson, word: PlannedWord, preferred: IndividualType[]) {
	const previous = lesson.exercises.at(-1)?.type
	const used = new Set(lesson.exercises.filter(exercise => exercise.wordIds.includes(word.id)).map(exercise => exercise.type))
	const allowed = preferred.filter(type => type !== previous && (type === 'translate' || type === 'choose_spelling' || canUseSentence(word)))
	return allowed.find(type => !used.has(type)) ?? allowed[0] ?? individualTypes.find(type => type !== previous && (type === 'translate' || type === 'choose_spelling'))!
}

// Общий план повторений используется как запасной вариант для новых пользователей.
// При открытии урока сервер ставит на эти места персональные просроченные слова.
export function pickReviewWords(known: PlannedWord[], lastPracticed: Map<number, number>) {
	return [...known].sort((a, b) =>
		(lastPracticed.get(a.id) ?? a.introducedAt) - (lastPracticed.get(b.id) ?? b.introducedAt) || a.id - b.id
	).slice(0, 4)
}

function buildNew(plan: ContentPlan, lesson: PlannedLesson, targets: PlannedWord[], reviews: PlannedWord[]) {
	let reviewIndex = 0
	let contextCount = 0
	for (const [index, word] of targets.entries()) {
		const types: IndividualType[] = index % 2 === 0 ? ['translate', 'choose_spelling'] : ['choose_spelling', 'translate']
		if (contextByTarget.has(word.ar) || displayTokens(word.ar).length > 1) {
			const buildFirst = contextByTarget.has(word.ar) ? contextCount++ % 2 === 0 : index % 2 === 0
			if (buildFirst) types.unshift('build_sentence', 'fill_gap')
			else types.unshift('fill_gap', 'build_sentence')
		}
		addIndividual(plan, lesson, word, chooseType(lesson, word, types))
		if (reviewIndex < Math.ceil((index + 1) * reviews.length / targets.length)) {
			const review = reviews[reviewIndex++]
			addIndividual(plan, lesson, review, chooseType(lesson, review, ['translate', 'choose_spelling']))
		}
	}
	addPairs(lesson, targets)
}

function pickMasterOldWords(plan: ContentPlan, topic: string, startOrder: number, count: number) {
	const related = links[topic] ?? []
	const groups = related.map(slug => plan.words.filter(word => word.topic === slug && word.introducedAt < startOrder))
	const result: PlannedWord[] = []
	for (let index = 0; result.length < count && groups.some(group => index < group.length); index++) {
		for (const group of groups) {
			if (group[index] && !result.some(word => word.id === group[index].id)) result.push(group[index])
			if (result.length === count) break
		}
	}
	return result
}

function buildRevision(plan: ContentPlan, lesson: PlannedLesson, total: number, targets: PlannedWord[], pairs: PlannedWord[], anchors: PlannedWord[]) {
	const pairIds = new Set(pairs.map(word => word.id))
	const regular = targets.filter(word => !pairIds.has(word.id) && !anchors.includes(word))
	const order = [anchors[0], regular.shift()!, anchors[1], regular.shift()!]
	const firstTypes: IndividualType[] = ['fill_gap', 'translate', 'build_sentence', 'choose_spelling']
	const addMixed = (word: PlannedWord) => {
		const offset = lesson.exercises.length % individualTypes.length
		const preferred = [...individualTypes.slice(offset), ...individualTypes.slice(0, offset)]
		addIndividual(plan, lesson, word, chooseType(lesson, word, preferred))
	}
	for (const [index, word] of order.entries()) {
		if (!word) throw new Error(`Недостаточно слов для всех типов в уроке ${lesson.orderNum}`)
		addIndividual(plan, lesson, word, firstTypes[index])
	}
	for (const word of regular) {
		addMixed(word)
	}
	while (lesson.exercises.length < total - 1) {
		const previousId = lesson.exercises.at(-1)?.wordIds[0]
		const word = [...targets].filter(item => item.id !== previousId).sort((a, b) =>
			lesson.exercises.filter(exercise => exercise.wordIds.includes(a.id)).length -
			lesson.exercises.filter(exercise => exercise.wordIds.includes(b.id)).length || a.id - b.id
		)[0]
		addMixed(word)
	}
	if (lesson.exercises.length !== total - 1) throw new Error(`Превышен размер урока ${lesson.orderNum}`)
	addPairs(lesson, pairs)
}

function buildTopicRevision(plan: ContentPlan, topicWords: PlannedWord[], review: PlannedLesson, pairs: PlannedLesson, master: PlannedLesson, oldWords: PlannedWord[]) {
	// Общий бюджет двух уроков обеспечивает покрытие всей темы и связанных слов.
	const total = Math.max(24, topicWords.length + oldWords.length - 8)
	const reviewTotal = Math.ceil(total / 2)
	const masterTotal = Math.floor(total / 2)
	const reviewCapacity = reviewTotal + 4
	const masterCapacity = masterTotal + 4 - oldWords.length
	const reviewWordCount = Math.min(reviewCapacity, Math.max(Math.ceil(topicWords.length / 2), topicWords.length - masterCapacity))
	const anchors = topicWords.filter(canUseSentence).slice(0, 4)
	if (anchors.length !== 4) throw new Error(`Для темы ${review.topic} нужны четыре слова с контекстом`)
	const reviewAnchors = anchors.slice(0, 2)
	const masterAnchors = anchors.slice(2)
	const remaining = topicWords.filter(word => !anchors.includes(word))
	const reviewWords = [...reviewAnchors, ...remaining.slice(0, reviewWordCount - 2)]
	const masterWords = [...masterAnchors, ...remaining.slice(reviewWordCount - 2)]
	const reviewPairs = reviewWords.filter(word => !reviewAnchors.includes(word)).slice(0, 5)
	const masterPairs = [
		...masterWords.filter(word => !masterAnchors.includes(word)).slice(0, oldWords.length ? 3 : 5),
		...oldWords.slice(0, 2)
	]
	buildRevision(plan, review, reviewTotal, reviewWords, reviewPairs, reviewAnchors)
	const rounds = topicWords.length < 20 ? 3 : 4
	for (let round = 0; round < rounds; round++) {
		addPairs(pairs, topicWords.filter((_, index) => index % rounds === round))
	}
	buildRevision(plan, master, masterTotal, [...masterWords, ...oldWords], masterPairs, masterAnchors)
}

// Разбираем значения в контексте. Порядок слов в аятах сохраняется.
function buildReading(lesson: PlannedLesson, words: PlannedWord[]) {
	const known = words.filter(word => word.introducedAt <= lesson.orderNum)
	if (lesson.type === 'pairs') {
		const rounds = Math.ceil(known.length / 6)
		for (let i = 0; i < rounds; i++) addPairs(lesson, known.filter((_, index) => index % rounds === i))
		return
	}
	const targets = lesson.type === 'new'
		? known.filter(word => word.introducedAt === lesson.orderNum)
		: known.filter((_, index) => index % 2 === (lesson.type === 'review' ? 0 : 1))
	const practice = [...targets]
	for (const word of known) {
		if (practice.length >= 5) break
		if (!practice.includes(word)) practice.push(word)
	}
	for (const [index, word] of practice.entries()) {
		const type = (index + (lesson.type === 'master' ? 1 : 0)) % 2 === 0 ? 'translate' : 'choose_spelling'
		lesson.exercises.push({ type, wordIds: [word.id], orderInLesson: index + 1 })
	}
	addPairs(lesson, practice.slice(-6))
}

export function buildContentPlan(): ContentPlan {
	const plan: ContentPlan = {
		words: [],
		sentences: (sentencesData as Omit<PlannedSentence, 'id'>[]).map((sentence, index) => ({ ...sentence, id: index + 1 })),
		lessons: []
	}
	for (const [topicIndex, topic] of TOPICS.entries()) {
		const source = (wordsData as SourceWord[]).filter(word => word.topic === topic.slug)
		const base = Math.floor(source.length / 4)
		const extra = source.length % 4
		let index = 0
		for (let group = 1; group <= 4; group++) {
			const size = base + (group <= extra ? 1 : 0)
			const groupWords = source.some(word => word.lesson !== undefined)
				? source.filter(word => word.lesson === group) : source.slice(index, index + size)
			for (const word of groupWords) {
				plan.words.push({ ...word, id: plan.words.length + 1, introducedAt: topicIndex * 7 + group })
			}
			index += size
		}
	}
	const lastPracticed = new Map<number, number>()
	for (const [topicIndex, topic] of TOPICS.entries()) {
		const start = topicIndex * 7 + 1
		const topicWords = plan.words.filter(word => word.topic === topic.slug)
		const makeLesson = (number: number, type: LessonType, title: string): PlannedLesson => ({
			orderNum: start + number - 1, topic: topic.slug, type, title: `${topic.title} · ${title}`, exercises: []
		})
		for (let slot = 1; slot <= 4; slot++) {
			const lesson = makeLesson(slot, 'new', String(slot))
			const targets = topicWords.filter(word => word.introducedAt === lesson.orderNum)
			const reviews = pickReviewWords(plan.words.filter(word => !passages(word.topic) && word.introducedAt < lesson.orderNum), lastPracticed)
			if (passages(topic.slug)) buildReading(lesson, topicWords)
			else buildNew(plan, lesson, targets, reviews)
			plan.lessons.push(lesson)
			for (const exercise of lesson.exercises) for (const id of exercise.wordIds) lastPracticed.set(id, lesson.orderNum)
		}
		const review = makeLesson(5, 'review', 'Закрепление')
		const pairs = makeLesson(6, 'pairs', 'Соедини пары')
		const master = makeLesson(7, 'master', 'Мастер-тест')
		const oldWords = passages(topic.slug) ? [] : pickMasterOldWords(plan, topic.slug, start, topicWords.length > 24 ? 6 : 4)
		if (passages(topic.slug)) {
			for (const lesson of [review, pairs, master]) buildReading(lesson, topicWords)
		} else buildTopicRevision(plan, topicWords, review, pairs, master, oldWords)
		plan.lessons.push(review, pairs, master)
		for (const lesson of [review, pairs, master]) {
			for (const exercise of lesson.exercises) for (const id of exercise.wordIds) lastPracticed.set(id, lesson.orderNum)
		}
	}
	return plan
}

export function validateLessonPlan(plan: ContentPlan): string[] {
	const errors: string[] = []
	const byId = new Map(plan.words.map(word => [word.id, word]))
	const bySentence = new Map(plan.sentences.map(sentence => [sentence.id, sentence]))
	if (contextByTarget.size !== contexts.length) errors.push('Повторяются целевые слова во фразах')
	for (const context of contexts) {
		if (!plan.words.some(word => word.ar === context.target) || !context.ru || context.ar.split('*').length !== 2) {
			errors.push(`Проверьте фразу для «${context.target}»`)
		}
	}
	const fail = (lesson: PlannedLesson, message: string) => errors.push(`Урок ${lesson.orderNum} (${lesson.topic}, ${lesson.type}): ${message}`)
	if (plan.lessons.length !== TOPICS.length * 7) errors.push('Ожидалось ровно семь уроков на каждую активную тему')
	if (plan.words.length !== (wordsData as SourceWord[]).filter(word => TOPICS.some(topic => topic.slug === word.topic)).length) errors.push('При сборке потеряны слова активных тем')
	for (const [topicIndex, topic] of TOPICS.entries()) {
		const topicLessons = plan.lessons.filter(lesson => lesson.topic === topic.slug)
		const topicIds = new Set(plan.words.filter(word => word.topic === topic.slug).map(word => word.id))
		const expectedTypes = ['new', 'new', 'new', 'new', 'review', 'pairs', 'master']
		if (topicLessons.length !== 7 || topicLessons.some((lesson, index) => lesson.type !== expectedTypes[index] || lesson.orderNum !== topicIndex * 7 + index + 1)) {
			errors.push(`Тема ${topic.slug}: нарушена структура семи уроков`)
		}
		const sections = passages(topic.slug)
		if (sections) {
			if (sections.length !== 4) errors.push('Ожидалось четыре отрывка для ' + topic.slug)
			sections.forEach((section, index) => {
				const targets = plan.words.filter(word => word.introducedAt === topicIndex * 7 + index + 1)
				if (targets.length !== section.parts.length || targets.some((word, i) => word.ar !== section.parts[i].ar || word.ru !== section.parts[i].ru)) {
					errors.push('Словарь не соответствует разбору ' + section.ref)
				}
			})
		}
		const jointCoverage = new Set<number>()
		for (const lesson of topicLessons) {
			const exercises = lesson.exercises
			const newIds = new Set(plan.words.filter(word => word.introducedAt === lesson.orderNum).map(word => word.id))
			const individual = exercises.filter(exercise => exercise.type !== 'match_pairs')
			const pairExercises = exercises.filter(exercise => exercise.type === 'match_pairs')
			const targetIds = exercises.flatMap(exercise => exercise.wordIds)
			const oldTargetIds = new Set(targetIds.filter(id => !topicIds.has(id)))
			if (exercises.some((exercise, index) => exercise.orderInLesson !== index + 1)) fail(lesson, 'нарушен order_in_lesson')
			for (const exercise of exercises) {
				if (!exercise.wordIds.length || new Set(exercise.wordIds).size !== exercise.wordIds.length || exercise.wordIds.some(id => !byId.has(id) || byId.get(id)!.introducedAt > lesson.orderNum)) fail(lesson, 'неизвестное, повторяющееся или ещё не введённое слово в упражнении')
				if (exercise.type !== 'match_pairs' && exercise.wordIds.length !== 1) fail(lesson, 'индивидуальное упражнение должно иметь одно целевое слово')
				if (exercise.type === 'fill_gap' || exercise.type === 'build_sentence') {
					const sentence = bySentence.get(exercise.sentenceId!)
					const word = byId.get(exercise.wordIds[0])
					if (!sentence || !word || !sentenceUsesIntroducedWords(sentence, word, plan.words, lesson.orderNum) ||
						(exercise.type === 'fill_gap' && sentence.arWithGap.split('___').length !== 2) ||
						(exercise.type === 'build_sentence' && sentence.blocks.length < 2)) fail(lesson, 'невалидное предложение для целевого слова')
				}
			}
			for (let index = 1; index < individual.length; index++) {
				if (individual[index].type === individual[index - 1].type || individual[index].wordIds[0] === individual[index - 1].wordIds[0]) fail(lesson, 'два соседних задания одного типа или на одно слово')
			}
			if (exercises.at(-1)?.type !== 'match_pairs') fail(lesson, 'последнее упражнение должно соединять пары')
			if (passages(topic.slug)) {
				if (oldTargetIds.size || individual.some(item => !['translate', 'choose_spelling'].includes(item.type))) fail(lesson, 'некорректный разбор аята')
				if (lesson.type === 'new' && (!newIds.size || [...newIds].some(id => !targetIds.includes(id)))) fail(lesson, 'пропущены слова аята')
				if (lesson.type === 'pairs' && (individual.length || new Set(targetIds).size !== topicIds.size || targetIds.length !== topicIds.size)) fail(lesson, 'проверьте пары аята')
				if (lesson.type === 'review' || lesson.type === 'master') targetIds.forEach(id => jointCoverage.add(id))
				continue
			}
			if (lesson.type === 'new') {
				if (topicIndex >= 2 && (!individual.some(item => item.type === 'build_sentence') || !individual.some(item => item.type === 'fill_gap'))) {
					fail(lesson, 'нужны сборка предложения и заполнение пропуска')
				}
				const count = newIds.size
				const expectedCount = topic.slug === 'greetings' ? [5, 5, 4, 4][lesson.orderNum - topicIndex * 7 - 1] : undefined
				if (expectedCount !== undefined ? count !== expectedCount : count < 5 || count > 8) fail(lesson, 'неверное количество новых слов')
				const newTargets = individual.filter(exercise => newIds.has(exercise.wordIds[0]))
				const reviewTargets = individual.filter(exercise => !newIds.has(exercise.wordIds[0]))
				const availableOld = plan.words.filter(word => word.introducedAt < lesson.orderNum).length
				if (newTargets.length !== count || new Set(newTargets.map(exercise => exercise.wordIds[0])).size !== count) fail(lesson, 'каждое новое слово должно быть индивидуальной целью ровно один раз')
				if (reviewTargets.length !== Math.min(4, availableOld) || new Set(reviewTargets.map(exercise => exercise.wordIds[0])).size !== reviewTargets.length) fail(lesson, 'неверные повторы')
				if (!newIds.has(individual[0]?.wordIds[0]) || individual.some((exercise, index) => index > 0 && !newIds.has(exercise.wordIds[0]) && !newIds.has(individual[index - 1].wordIds[0]))) fail(lesson, 'нарушено чередование новых слов и повторов')
				if (pairExercises.length !== 1 || pairExercises[0].wordIds.length !== count || pairExercises[0].wordIds.some(id => !newIds.has(id))) fail(lesson, 'пары должны содержать все новые слова')
				if (exercises.length !== count + Math.min(4, availableOld) + 1 || exercises.length > 14) fail(lesson, 'неверная длина нового урока')
			} else {
				if (newIds.size) fail(lesson, 'в уроке закрепления не должно быть новых слов')
				if (lesson.type === 'pairs') {
					if (individual.length || pairExercises.length < 3 || pairExercises.length > 4 || pairExercises.some(exercise => exercise.wordIds.length < 5 || exercise.wordIds.length > 8) || targetIds.length !== topicIds.size || new Set(targetIds).size !== topicIds.size || oldTargetIds.size) fail(lesson, 'раунды пар должны покрывать всю тему без повторов')
				} else {
					if (exercises.length < 12 || exercises.length > 15 || new Set(exercises.map(exercise => exercise.type)).size !== 5 || pairExercises.length !== 1 || pairExercises[0].wordIds.length !== 5) fail(lesson, 'ожидалось 12–15 упражнений всех пяти типов и финальные пять пар')
					for (const id of targetIds) if (topicIds.has(id)) jointCoverage.add(id)
					if (lesson.type === 'review' && oldTargetIds.size) fail(lesson, 'закрепление содержит слова другой темы')
					if (lesson.type === 'master') {
						const expectedOld = topicIndex === 0 ? 0 : topicIds.size > 24 ? 6 : 4
						if (oldTargetIds.size !== expectedOld || [...oldTargetIds].some(id => !(links[topic.slug] ?? []).includes(byId.get(id)?.topic ?? ''))) fail(lesson, 'неверный пул старых слов из связанных тем')
						if (pairExercises[0]?.wordIds.filter(id => !topicIds.has(id)).length !== (expectedOld ? 2 : 0)) fail(lesson, 'неверный состав финальных пар мастер-теста')
					}
				}
			}
		}
		if ([...topicIds].some(id => !jointCoverage.has(id))) errors.push(`Тема ${topic.slug}: закрепление и мастер-тест вместе не покрывают все слова`)
	}
	return errors
}
