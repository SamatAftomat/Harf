import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { lessons } from "@/db/schema";
import { eq } from "drizzle-orm";
import { updateStrength } from "@/lib/session";

// Проверка ответа: обновляем расписание повторения слова, возвращаем корректность.
export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  const lessonId = Number(id);
  const body = await req.json();
  const { deviceId, wordId, correct } = body as {
    deviceId: string;
    wordId?: number;
    correct: boolean;
  };

  if (!deviceId) {
    return NextResponse.json({ error: "deviceId required" }, { status: 400 });
  }

  // Интервалы считаются в номерах урока, поэтому достаём orderNum.
  const [lesson] = await db
    .select()
    .from(lessons)
    .where(eq(lessons.id, lessonId))
    .limit(1);

  let strength: number | null = null;
  if (typeof wordId === "number") {
    strength = await updateStrength(
      deviceId,
      wordId,
      !!correct,
      lesson?.orderNum ?? 1
    );
  }

  return NextResponse.json({ ok: true, correct: !!correct, strength });
}
