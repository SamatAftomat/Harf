import fs from 'node:fs'
import path from 'node:path'

type Word = {
	ar: string
	ar_plain: string
	ru: string
	level: string
	topic: string
	pos: string
	lesson?: number
}

type Helper = {
	key: string
	ar: string
	ar_plain: string
	ru: string
	role: string
}

type Sentence = {
	arWithGap: string
	ru: string
	answer: string
	blocks: string[]
	level: string
	topic: string
	lesson?: number
	exercise?: 'fill_gap' | 'build_sentence'
}

type Name = {
	ar: string
	plain: string
	ru: string
	tr?: string
}

type Names = {
	male: Name[]
	female: Name[]
}

const root = process.cwd()
const readJson = <T>(name: string) =>
	JSON.parse(fs.readFileSync(path.join(root, 'content', name), 'utf8')) as T
const words = readJson<Word[]>('words-a1.json')
const helpers = readJson<Helper[]>('helpers-a1.json')
const sentences = readJson<Sentence[]>('sentences-a1.json')
const names = readJson<Names>('names.json')
const errors: string[] = []

function normalizeToken(value: string) {
	return value
		.normalize('NFD')
		.replace(/[\u064B-\u065F\u0670\u0640]/g, '')
		.replace(/[؟،,.!?]/g, '')
		.trim()
}

const knownTokens = new Set<string>()
const seenWordAr = new Set<string>()
for (const word of words) {
	if (!word.ar || !word.ar_plain || !word.ru || !word.topic || !word.pos) {
		errors.push(`Некорректное слово: ${JSON.stringify(word)}`)
	}
	if (seenWordAr.has(word.ar)) errors.push(`Слово повторяется в словаре: ${word.ar}`)
	seenWordAr.add(word.ar)
	for (const token of word.ar_plain.split(/\s+/)) knownTokens.add(normalizeToken(token))
}

const helperKeys = new Set<string>()
for (const helper of helpers) {
	if (!helper.key || !helper.ar || !helper.ar_plain || !helper.ru || !helper.role) {
		errors.push(`Некорректная вспомогательная запись: ${JSON.stringify(helper)}`)
	}
	if (helperKeys.has(helper.key)) errors.push(`Повторяется key вспомогательного слова: ${helper.key}`)
	helperKeys.add(helper.key)
	for (const token of helper.ar_plain.split(/\s+/)) knownTokens.add(normalizeToken(token))
}

if (names.male.length !== 10 || names.female.length !== 10) {
	errors.push(`В names.json должно быть по 10 мужских и женских имён (сейчас ${names.male.length}/${names.female.length})`)
}
const seenNamePlain = new Set<string>()
for (const name of [...names.male, ...names.female]) {
	if (!name.ar || !name.plain || !name.ru) errors.push(`Некорректное имя: ${JSON.stringify(name)}`)
	if (seenNamePlain.has(name.plain)) errors.push(`Имя повторяется: ${name.plain}`)
	seenNamePlain.add(name.plain)
	for (const token of name.plain.split(/\s+/)) knownTokens.add(normalizeToken(token))
}

const sentenceKeys = new Set<string>()
for (const [index, sentence] of sentences.entries()) {
	const needsGap = sentence.exercise !== 'build_sentence'
	if (!sentence.ru || !sentence.topic || !sentence.blocks?.length || (needsGap && !sentence.arWithGap.includes('___'))) {
		errors.push(`Предложение #${index + 1}: не заполнены обязательные поля или нет пропуска`)
	}
	if (sentence.lesson !== undefined && (!Number.isInteger(sentence.lesson) || sentence.lesson < 1 || sentence.lesson > 4)) {
		errors.push(`Предложение #${index + 1}: некорректный номер урока ${sentence.lesson}`)
	}
	for (const block of sentence.blocks ?? []) {
		for (const token of block.split(/\s+/)) {
			if (!knownTokens.has(normalizeToken(token))) {
				errors.push(`Предложение #${index + 1}: неизвестный токен «${token}» (${sentence.ru})`)
			}
		}
	}
	const key = `${sentence.topic}:${sentence.blocks.join('|')}`
	if (sentenceKeys.has(key)) errors.push(`Повторяется предложение: ${sentence.ru}`)
	sentenceKeys.add(key)
}

const wordsByTopic = new Map<string, number>()
for (const word of words) wordsByTopic.set(word.topic, (wordsByTopic.get(word.topic) ?? 0) + 1)
for (const [topic, count] of wordsByTopic) {
	if (count < 1) errors.push(`Тема ${topic}: нет слов`)
}

// Первые три темы собираются вручную: в каждом уроке 6–8 слов,
// слово не повторяется между уроками. Знакомство короче: 3 урока.
const expectedLessons = new Map([
	['greetings', 3],
	['polite', 4],
	['numbers', 4]
])
for (const topic of expectedLessons.keys()) {
	const topicWords = words.filter(word => word.topic === topic)
	const byLesson = new Map<number, Word[]>()
	for (const word of topicWords) {
		if (!word.lesson) {
			errors.push(`Тема ${topic}: у слова «${word.ar}» не указан номер урока`)
			continue
		}
		byLesson.set(word.lesson, [...(byLesson.get(word.lesson) ?? []), word])
	}
	const lessonCount = expectedLessons.get(topic) ?? 4
	for (let lesson = 1; lesson <= lessonCount; lesson++) {
		const count = byLesson.get(lesson)?.length ?? 0
		if (count < 6 || count > 8) {
			errors.push(`Тема ${topic}, урок ${lesson}: ожидалось 6–8 слов, сейчас ${count}`)
		}
	}
	if (byLesson.size !== lessonCount) errors.push(`Тема ${topic}: ожидалось ${lessonCount} урока, сейчас ${byLesson.size}`)
}

if (errors.length) {
	console.error(`Проверка контента не пройдена: ${errors.length} ошибок`)
	for (const error of errors) console.error(`- ${error}`)
	process.exitCode = 1
} else {
	console.log(
		`Контент в порядке: ${words.length} слов, ${helpers.length} вспомогательных записей, ${sentences.length} предложений, ${names.male.length + names.female.length} имён; все токены предложений найдены.`
	)
}
