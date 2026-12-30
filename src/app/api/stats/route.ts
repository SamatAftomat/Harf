import { telegramUser, unauthorized } from '@/lib/telegram-auth'
import { NextRequest, NextResponse } from "next/server";
import { getOrCreateStats } from "@/lib/session";
import { db } from "@/db";
import { sql } from "drizzle-orm";
import { ensureAttemptStorage } from "@/lib/learning-attempts";
import { lessonItems } from "@/db/schema";

export async function GET(req: NextRequest) {
  const user = telegramUser(req)
  if (!user) return unauthorized()
  const deviceId = user.key

  const stats = await getOrCreateStats(deviceId);
  const contentLessons = await db.selectDistinct({ id: lessonItems.lessonId }).from(lessonItems);
  const activeIds = new Set(contentLessons.map(lesson => lesson.id));
  const completedLessons = (JSON.parse(stats.completedLessons) as number[]).filter(id => activeIds.has(id));
  if (!req.nextUrl.searchParams.has("profile")) {
    return NextResponse.json({
      completedLessons, totalLessons: activeIds.size, startLesson: stats.startLesson,
      streak: stats.streak, xp: stats.xp, gems: stats.gems, freezeCount: stats.freezeCount
    });
  }
  await ensureAttemptStorage();
  const summary = await db.get<{nickname: string | null; vocabulary: number; correct: number; total: number; dates: string | null}>(sql`
    SELECT (SELECT nickname FROM harf_profiles WHERE account = ${deviceId}) AS nickname,
      (SELECT count(*) FROM words w JOIN lessons l ON l.order_num = w.introduced_at
       WHERE l.id IN (SELECT value FROM json_each(${JSON.stringify(completedLessons)}))) AS vocabulary,
      sum(json_extract(result, '$.correctCount')) AS correct,
      sum(json_extract(result, '$.total')) AS total,
      group_concat(DISTINCT json_extract(result, '$.completedOn')) AS dates
    FROM learning_attempts WHERE device_id = ${deviceId} AND lesson_id IS NOT NULL AND result IS NOT NULL
  `);
  return NextResponse.json({
    telegramName: user.name,
    nickname: summary?.nickname ?? "",
    vocabulary: summary?.vocabulary ?? 0,
    accuracy: summary?.total ? Math.round(100 * summary.correct / summary.total) : null,
    dates: [...new Set([...(summary?.dates?.split(",") ?? []), stats.lastActivityDate].filter(Boolean))],
    streak: stats.streak,
    xp: stats.xp,
    gems: stats.gems,
    freezeCount: stats.freezeCount,
    startLesson: stats.startLesson,
    totalLessons: activeIds.size,
    completedLessons,
  });
}

export async function POST(req: NextRequest) {
  const user = telegramUser(req)
  if (!user) return unauthorized()
  const body = await req.json().catch(() => null)
  const nickname = typeof body?.nickname === "string" ? body.nickname.trim() : null
  if (nickname === null || nickname.length > 32 || /[\u0000-\u001f\u202a-\u202e]/.test(nickname)) {
    return NextResponse.json({ error: "Проверь имя" }, { status: 400 })
  }
  await db.run(sql`INSERT INTO harf_profiles(account, nickname) VALUES (${user.key}, ${nickname})
    ON CONFLICT(account) DO UPDATE SET nickname = excluded.nickname`)
  return NextResponse.json({ nickname })
}
