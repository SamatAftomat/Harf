import fs from 'node:fs'
import path from 'node:path'

type Word = {
	ar: string
	ar_plain: string
	ru: string
	level: string
	topic: string
	pos: string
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
}

const root = process.cwd()
const readJson = <T>(name: string) =>
	JSON.parse(fs.readFileSync(path.join(root, 'content', name), 'utf8')) as T
const words = readJson<Word[]>('words-a1.json')
const helpers = readJson<Helper[]>('helpers-a1.json')
const sentences = readJson<Sentence[]>('sentences-a1.json')
const errors: string[] = []

function normalizeToken(value: string) {
	return value
		.normalize('NFD')
		.replace(/[\u064B-\u065F\u0670\u0640]/g, '')
		.replace(/[؟،,.!?]/g, '')
		.trim()
}

const knownTokens = new Set<string>()
for (const word of words) {
	if (!word.ar || !word.ar_plain || !word.ru || !word.topic || !word.pos) {
		errors.push(`Некорректное слово: ${JSON.stringify(word)}`)
	}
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

const sentenceKeys = new Set<string>()
for (const [index, sentence] of sentences.entries()) {
	if (!sentence.ru || !sentence.topic || !sentence.blocks?.length || !sentence.arWithGap.includes('___')) {
		errors.push(`Предложение #${index + 1}: не заполнены обязательные поля или нет пропуска`)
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

if (errors.length) {
	console.error(`Проверка контента не пройдена: ${errors.length} ошибок`)
	for (const error of errors) console.error(`- ${error}`)
	process.exitCode = 1
} else {
	console.log(
		`Контент в порядке: ${words.length} карточечных слов, ${helpers.length} вспомогательных записей, ${sentences.length} предложений; все токены предложений найдены.`
	)
}
