import { passages } from '@/lib/readings'
import { telegramUser, unauthorized } from '@/lib/telegram-auth'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { words } from '@/db/schema'
import { ensureCurriculumSchema } from '@/db/curriculum-schema'
import { buildOptions, shuffle, type StoredExercise } from '@/lib/exercises'
import { AttemptError, createAttempt, finishPlacementAttempt, readAttemptKey, submitAttemptAnswer } from '@/lib/learning-attempts'

// Тест уровня: до восьми вопросов из разных тем, определяющих стартовый урок.
export async function GET(req: NextRequest) {
  const user = telegramUser(req)
  if (!user) return unauthorized()
  const deviceId = user.key
	await ensureCurriculumSchema(db)
	const dictionary = await db.select().from(words)
	const active = dictionary.filter(word => word.introducedAt !== null && !passages(word.topic))
	const allWords = active.length ? active : dictionary
	const byTopic = new Map<string, typeof allWords>()
	for (const word of allWords) {
		const group = byTopic.get(word.topic) ?? []
		group.push(word)
		byTopic.set(word.topic, group)
	}

	const picked = shuffle([...byTopic.values()].map(group => shuffle(group)[0])).slice(0, 8)
	const questions: StoredExercise[] = picked.map(word => ({
		id: `q-${word.id}`,
		type: 'translate',
		wordId: word.id,
		promptAr: word.ar,
		options: buildOptions(
			word.ru,
			byTopic.get(word.topic)!.map(item => item.ru),
			4,
			allWords.map(item => item.ru)
		),
		answer: word.ru
	}))

	if (questions.length === 0) return NextResponse.json({ error: 'no questions' }, { status: 404 })
	const attempt = await createAttempt(deviceId, questions)
	return NextResponse.json({ attemptId: attempt.attemptId, questions: attempt.exercises }, {
		headers: { 'Cache-Control': 'no-store' }
	})
}

export async function POST(req: NextRequest) {
	const user = telegramUser(req)
	if (!user) return unauthorized()
	const body = { ...await req.json().catch(() => null), deviceId: user.key }
	try {
		const key = readAttemptKey(body, null)
		if (body.action === 'answer') {
			return NextResponse.json(await submitAttemptAnswer(key, body.exerciseId, body.response))
		}
		if (body.action === 'finish') return NextResponse.json(await finishPlacementAttempt(key))
		return NextResponse.json({ error: 'invalid action' }, { status: 400 })
	} catch (error) {
		if (error instanceof AttemptError) return NextResponse.json({ error: error.message }, { status: error.status })
		throw error
	}
}

