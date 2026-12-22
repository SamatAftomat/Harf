import { NextRequest, NextResponse } from "next/server";
import { getOrCreateStats } from "@/lib/session";
import { db } from "@/db";
import { lessonItems } from "@/db/schema";

export async function GET(req: NextRequest) {
  const deviceId = req.nextUrl.searchParams.get("deviceId");
  if (!deviceId) {
    return NextResponse.json({ error: "deviceId required" }, { status: 400 });
  }

  const stats = await getOrCreateStats(deviceId);
  const contentLessons = await db.selectDistinct({ id: lessonItems.lessonId }).from(lessonItems);
  const activeIds = new Set(contentLessons.map(lesson => lesson.id));
  return NextResponse.json({
    streak: stats.streak,
    xp: stats.xp,
    gems: stats.gems,
    freezeCount: stats.freezeCount,
    startLesson: stats.startLesson,
    totalLessons: activeIds.size,
    completedLessons: (JSON.parse(stats.completedLessons) as number[]).filter(id => activeIds.has(id)),
  });
}
