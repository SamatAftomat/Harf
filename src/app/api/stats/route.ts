import { NextRequest, NextResponse } from "next/server";
import { getOrCreateStats } from "@/lib/session";

export async function GET(req: NextRequest) {
  const deviceId = req.nextUrl.searchParams.get("deviceId");
  if (!deviceId) {
    return NextResponse.json({ error: "deviceId required" }, { status: 400 });
  }

  const stats = await getOrCreateStats(deviceId);
  return NextResponse.json({
    streak: stats.streak,
    xp: stats.xp,
    gems: stats.gems,
    freezeCount: stats.freezeCount,
    startLesson: stats.startLesson,
    completedLessons: JSON.parse(stats.completedLessons),
  });
}
