import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { learningAttempts, userStats, userProgress } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getOrCreateStats } from "@/lib/session";
import { ensureAttemptStorage } from "@/lib/learning-attempts";

// Полный сброс прогресса устройства (чтобы пройти заново без инкогнито).
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const deviceId: string | undefined = body.deviceId;

  if (!deviceId) {
    return NextResponse.json({ error: "deviceId required" }, { status: 400 });
  }

  await ensureAttemptStorage();
  await db.transaction(async tx => {
    const stats = await getOrCreateStats(deviceId, tx);
    await tx.delete(learningAttempts).where(eq(learningAttempts.deviceId, deviceId));
    await tx.delete(userProgress).where(eq(userProgress.deviceId, deviceId));
    await tx.update(userStats).set({
      streak: 0,
      xp: 0,
      gems: 0,
      freezeCount: 0,
      startLesson: 1,
      completedLessons: "[]",
      lastActivityDate: null,
    }).where(eq(userStats.id, stats.id));
  });

  return NextResponse.json({ ok: true });
}
