import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { words, userStats, lessons } from '@/db/schema'
import { eq, asc } from 'drizzle-orm'
import { getOrCreateStats } from '@/lib/session'

// Перемешать массив (Fisher–Yates)
function shuffle<T>(arr: T[]): T[] {
	const a = [...arr]
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1))
		;[a[i], a[j]] = [a[j], a[i]]
	}
	return a
}

// Тест уровня: 8 вопросов из РАЗНЫХ тем, определяет стартовый урок.
export async function GET() {
	const allWords = await db.select().from(words)

	// Группируем слова по темам
	const byTopic = new Map<string, typeof allWords>()
	for (const w of allWords) {
		if (!byTopic.has(w.topic)) byTopic.set(w.topic, [])
		byTopic.get(w.topic)!.push(w)
	}

	// Берём по одному случайному слову из каждой темы (5 тем → 5 вопросов)
	const onePerTopic: typeof allWords = []
	for (const list of byTopic.values()) {
		onePerTopic.push(shuffle(list)[0])
	}

	// Перемешиваем и берём 8 вопросов; если тем меньше — сколько есть
	const picked = shuffle(onePerTopic).slice(0, 8)

	const questions = picked.map(w => {
		// Дистракторы: переводы ДРУГИХ слов, желательно из той же темы,
		// чтобы варианты были правдоподобными. Всегда 4 варианта всего.
		const sameTopic = byTopic.get(w.topic)!.filter(x => x.id !== w.id)
		const otherTopic = allWords.filter(
			x => x.id !== w.id && x.topic !== w.topic
		)

		const distractors = shuffle([...shuffle(sameTopic), ...shuffle(otherTopic)])
			.map(x => x.ru)
			.filter(ru => ru !== w.ru)

		// Уникальные дистракторы, максимум 3
		const uniqueDistractors = [...new Set(distractors)].slice(0, 3)

		return {
			wordId: w.id,
			ar: w.ar,
			arPlain: w.arPlain,
			options: shuffle([w.ru, ...uniqueDistractors]),
			answer: w.ru
		}
	})

	return NextResponse.json({ questions })
}

export async function POST(req: NextRequest) {
	const body = await req.json()
	const { deviceId, correct, total } = body as {
		deviceId: string
		correct: number
		total?: number
	}

	if (!deviceId) {
		return NextResponse.json({ error: 'deviceId required' }, { status: 400 })
	}

	const qTotal = total && total > 0 ? total : 8
	const ratio = correct / qTotal

	// Логика стартового урока по доле верных ответов (0..1).
	// Чем лучше результат — тем дальше стартуем (15 уроков с контентом).
	let startLesson = 1
	if (ratio >= 0.9) startLesson = 5
	else if (ratio >= 0.7) startLesson = 4
	else if (ratio >= 0.5) startLesson = 3
	else startLesson = 1

	const stats = await getOrCreateStats(deviceId)

	// Уроки до стартового считаем пройденными — иначе путь начнётся
	// с «дыркой» (старт с 3-го, а 1–2 висят незакрытыми).
	const allLessons = await db
		.select()
		.from(lessons)
		.orderBy(asc(lessons.orderNum))
	const completedBefore = allLessons
		.filter(l => l.orderNum < startLesson)
		.map(l => l.id)

	const prevCompleted: number[] = JSON.parse(stats.completedLessons)
	const merged = [...new Set([...prevCompleted, ...completedBefore])]

	await db
		.update(userStats)
		.set({ startLesson, completedLessons: JSON.stringify(merged) })
		.where(eq(userStats.id, stats.id))

	return NextResponse.json({ startLesson })
}
