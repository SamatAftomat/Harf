import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { userStats } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getOrCreateStats, computeStreak } from "@/lib/session";

// Завершение урока: XP, гемы, стрик.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const lessonId = Number(id);
  const body = await req.json();
  const { deviceId, correctCount, total } = body as {
    deviceId: string;
    correctCount: number;
    total: number;
  };

  if (!deviceId) {
    return NextResponse.json({ error: "deviceId required" }, { status: 400 });
  }

  const stats = await getOrCreateStats(deviceId);

  const accuracy = total > 0 ? correctCount / total : 1;
  const xpGain = Math.round(10 + accuracy * 10); // 10..20
  const gemGain = 5;

  const { streak, freezeCount } = computeStreak(
    stats.lastActivityDate,
    stats.streak,
    stats.freezeCount
  );

  const completed: number[] = JSON.parse(stats.completedLessons);
  if (!completed.includes(lessonId)) completed.push(lessonId);

  const [updated] = await db
    .update(userStats)
    .set({
      xp: stats.xp + xpGain,
      gems: stats.gems + gemGain,
      streak,
      freezeCount,
      lastActivityDate: new Date().toISOString().slice(0, 10),
      completedLessons: JSON.stringify(completed),
    })
    .where(eq(userStats.id, stats.id))
    .returning();

  return NextResponse.json({
    xpGain,
    gemGain,
    xp: updated.xp,
    gems: updated.gems,
    streak: updated.streak,
    completedLessons: completed,
  });
}
