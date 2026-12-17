import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { userStats } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getOrCreateStats } from "@/lib/session";

const FREEZE_COST = 50;

// Покупка заморозки стрика.
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { deviceId } = body as { deviceId: string };

  if (!deviceId) {
    return NextResponse.json({ error: "deviceId required" }, { status: 400 });
  }

  const stats = await getOrCreateStats(deviceId);

  if (stats.gems < FREEZE_COST) {
    return NextResponse.json(
      { error: "not enough gems", gems: stats.gems },
      { status: 400 }
    );
  }

  const [updated] = await db
    .update(userStats)
    .set({ gems: stats.gems - FREEZE_COST, freezeCount: stats.freezeCount + 1 })
    .where(eq(userStats.id, stats.id))
    .returning();

  return NextResponse.json({
    gems: updated.gems,
    freezeCount: updated.freezeCount,
  });
}
