import { telegramUser, unauthorized } from '@/lib/telegram-auth'
import { NextRequest, NextResponse } from "next/server";
import { AttemptError, readAttemptKey, submitAttemptAnswer } from "@/lib/learning-attempts";

// Ответ проверяется по сохранённому на сервере заданию.
export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;
  const lessonId = Number(id);
  if (!Number.isSafeInteger(lessonId) || lessonId < 1) {
    return NextResponse.json({ error: "bad id" }, { status: 400 });
  }
  const user = telegramUser(req)
  if (!user) return unauthorized()
  const body = { ...await req.json().catch(() => null), deviceId: user.key }
  try {
    const key = readAttemptKey(body, lessonId);
    const feedback = await submitAttemptAnswer(key, body.exerciseId, body.response);
    return NextResponse.json(feedback);
  } catch (error) {
    if (error instanceof AttemptError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
