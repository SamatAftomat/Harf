import { NextRequest, NextResponse } from "next/server";
import { buildLesson } from "@/lib/exercises";
import { AttemptError, createAttempt, validDeviceId } from "@/lib/learning-attempts";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const lessonId = Number(id);
  if (!Number.isSafeInteger(lessonId) || lessonId < 1) {
    return NextResponse.json({ error: "bad id" }, { status: 400 });
  }

  // deviceId нужен, чтобы подмешать слова, которые пора повторить
  const deviceId = req.nextUrl.searchParams.get("deviceId");
  if (!validDeviceId(deviceId)) {
    return NextResponse.json({ error: "deviceId required" }, { status: 400 });
  }
  const data = await buildLesson(lessonId, deviceId);
  if (!data || data.exercises.length === 0) {
    return NextResponse.json({ error: "lesson not found" }, { status: 404 });
  }

  try {
    const attempt = await createAttempt(deviceId, data.exercises, lessonId, data.lesson.orderNum);
    return NextResponse.json({ lesson: data.lesson, cards: data.cards, ...attempt }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AttemptError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
