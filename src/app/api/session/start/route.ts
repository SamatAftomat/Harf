import { NextRequest, NextResponse } from 'next/server'
import { getOrCreateStats } from '@/lib/session'
import { db } from '@/db'
import { lessons, lessonItems } from '@/db/schema'
import { asc, count } from 'drizzle-orm'

export async function POST(req: NextRequest) {
	const body = await req.json().catch(() => ({}))
	const deviceId: string | undefined = body.deviceId

	if (!deviceId) {
		return NextResponse.json({ error: 'deviceId required' }, { status: 400 })
	}

	const stats = await getOrCreateStats(deviceId)
	const allLessons = await db
		.select()
		.from(lessons)
		.orderBy(asc(lessons.orderNum))

	// Уроки без упражнений — заглушки «Скоро», на карте они заблокированы
	const itemCounts = await db
		.select({ lessonId: lessonItems.lessonId, cnt: count() })
		.from(lessonItems)
		.groupBy(lessonItems.lessonId)
	const hasContentMap = new Map(itemCounts.map(r => [r.lessonId, r.cnt > 0]))

	return NextResponse.json({
		deviceId,
		stats: {
			streak: stats.streak,
			xp: stats.xp,
			gems: stats.gems,
			freezeCount: stats.freezeCount,
			startLesson: stats.startLesson,
			completedLessons: JSON.parse(stats.completedLessons)
		},
		lessons: allLessons.map(l => ({
			...l,
			hasContent: hasContentMap.get(l.id) ?? false
		}))
	})
}
