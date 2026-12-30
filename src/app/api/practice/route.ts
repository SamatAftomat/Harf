import { passages } from '@/lib/readings'
import { telegramUser, unauthorized } from '@/lib/telegram-auth'
import { db } from '@/db'
import { lessons, userProgress, userStats, words } from '@/db/schema'
import { and, asc, desc, eq, inArray } from 'drizzle-orm'

export async function POST(request: Request) {
	const user = telegramUser(request)
	if (!user) return unauthorized()
	const [stats] = await db.select({ completedLessons: userStats.completedLessons }).from(userStats)
		.where(eq(userStats.deviceId, user.key)).orderBy(asc(userStats.id)).limit(1)
	if (!stats) return Response.json([])
	const ids: number[] = JSON.parse(stats.completedLessons)
	if (!ids.length) return Response.json([])
	const rows = await db.select({
		id: words.id, ar: words.ar, ru: words.ru, topic: lessons.title, slug: words.topic,
		stage: userProgress.reviewStage, lapses: userProgress.lapses, seen: userProgress.lastSeenAt
	}).from(words)
		.innerJoin(lessons, eq(lessons.orderNum, words.introducedAt))
		.leftJoin(userProgress, and(eq(userProgress.wordId, words.id), eq(userProgress.deviceId, user.key)))
		.where(inArray(lessons.id, ids))
		.orderBy(asc(lessons.orderNum), asc(words.id), desc(userProgress.lastSeenAt), desc(userProgress.id))

	const seenIds = new Set<number>()
	return Response.json(rows.flatMap(row => {
		if (seenIds.has(row.id)) return []
		seenIds.add(row.id)
		return [{
			reading: Boolean(passages(row.slug)), id: row.id, ar: row.ar, ru: row.ru, topic: row.topic.split(' · ')[0],
			mistake: row.stage === 0 && Boolean(row.lapses), seen: row.seen
		}]
	}))
}
