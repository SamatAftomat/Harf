import { NextRequest, NextResponse } from "next/server";
import { buildLesson } from "@/lib/exercises";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const lessonId = Number(id);
  if (Number.isNaN(lessonId)) {
    return NextResponse.json({ error: "bad id" }, { status: 400 });
  }

  // deviceId нужен, чтобы подмешать слова, которые пора повторить
  const deviceId = req.nextUrl.searchParams.get("deviceId") ?? undefined;
  const data = await buildLesson(lessonId, deviceId);
  if (!data) {
    return NextResponse.json({ error: "lesson not found" }, { status: 404 });
  }

  return NextResponse.json(data);
}
