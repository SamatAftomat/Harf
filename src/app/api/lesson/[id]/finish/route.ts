import { telegramUser, unauthorized } from '@/lib/telegram-auth'
import { NextRequest, NextResponse } from "next/server";
import { AttemptError, finishLessonAttempt, readAttemptKey } from "@/lib/learning-attempts";

// Завершение урока: XP, гемы, стрик.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const lessonId = Number(id);
  if (!Number.isSafeInteger(lessonId) || lessonId < 1) {
    return NextResponse.json({ error: "bad id" }, { status: 400 });
  }
  const user = telegramUser(req)
  if (!user) return unauthorized()
  const body = { ...await req.json().catch(() => null), deviceId: user.key }
  try {
    const result = await finishLessonAttempt(readAttemptKey(body, lessonId), body.responses);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AttemptError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
