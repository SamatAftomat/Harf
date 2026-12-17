import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { userStats, userProgress } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getOrCreateStats } from "@/lib/session";

// Полный сброс прогресса устройства (чтобы пройти заново без инкогнито).
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const deviceId: string | undefined = body.deviceId;

  if (!deviceId) {
    return NextResponse.json({ error: "deviceId required" }, { status: 400 });
  }

  const stats = await getOrCreateStats(deviceId);

  await db.delete(userProgress).where(eq(userProgress.deviceId, deviceId));

  await db
    .update(userStats)
    .set({
      streak: 0,
      xp: 0,
      gems: 0,
      freezeCount: 0,
      startLesson: 1,
      completedLessons: "[]",
      lastActivityDate: null,
    })
    .where(eq(userStats.id, stats.id));

  return NextResponse.json({ ok: true });
}
