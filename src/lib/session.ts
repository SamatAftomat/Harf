import { db } from "@/db";
import { userStats, userProgress, words } from "@/db/schema";
import { eq, and, lte, asc, desc, min, notInArray } from "drizzle-orm";

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type SessionDb = typeof db | DbTransaction;

// Интервалы повторения в номерах уроков (индекс = reviewStage).
// 1 → 3 → 7 → 16 → 35 уроков: тот же принцип растущего интервала,
// что в SM-2/Anki, но считается в пройденных уроках, а не в днях.
const REVIEW_INTERVALS = [1, 3, 7, 16, 35];

// Сегодняшняя дата в формате YYYY-MM-DD по локальному времени сервера.
export function today(): string {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}

// Найти или создать статистику устройства.
export async function getOrCreateStats(deviceId: string, connection?: SessionDb): Promise<typeof userStats.$inferSelect> {
  if (!connection) return db.transaction(tx => getOrCreateStats(deviceId, tx));
  const rows = await connection
    .select()
    .from(userStats)
    .where(eq(userStats.deviceId, deviceId))
    .orderBy(asc(userStats.id))
    .limit(1);

  if (rows.length > 0) return rows[0];

  const [created] = await connection
    .insert(userStats)
    .values({
      deviceId,
      streak: 0,
      xp: 0,
      gems: 0,
      freezeCount: 0,
      startLesson: 1,
      completedLessons: "[]",
      lastActivityDate: null,
    })
    .returning();

  return created;
}

// Обновить стрик при активности.
export function computeStreak(
  lastDate: string | null,
  streak: number,
  freezeCount: number
): { streak: number; freezeCount: number } {
  const now = today();
  if (lastDate === now) return { streak, freezeCount };

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const y = yesterday.toISOString().slice(0, 10);

  if (lastDate === y) {
    return { streak: streak + 1, freezeCount };
  }

  // Пропуск: если есть заморозка — сохраняем стрик, тратим одну
  if (lastDate !== null && freezeCount > 0) {
    return { streak: streak + 1, freezeCount: freezeCount - 1 };
  }

  // Пропуск без заморозки — сброс на 1 (день всё равно засчитан)
  return { streak: 1, freezeCount };
}

// Обновить успеваемость слова по кривой забывания.
// правильно: stage++ и следующий интервал из REVIEW_INTERVALS;
// ошибка: stage=0, lapses++, повтор через 1 урок (как в SM-2).
export async function updateStrength(
  deviceId: string,
  wordId: number,
  correct: boolean,
  lessonOrder: number = 1,
  connection: SessionDb = db
) {
  const progressKey = and(eq(userProgress.deviceId, deviceId), eq(userProgress.wordId, wordId));
  const rows = await connection
    .select()
    .from(userProgress)
    .where(progressKey)
    .orderBy(desc(userProgress.lastSeenAt), desc(userProgress.id))
    .limit(1);

  const now = new Date().toISOString();

  if (rows.length === 0) {
    const stage = correct ? 1 : 0;
    const gap = REVIEW_INTERVALS[0];
    await connection.insert(userProgress).values({
      deviceId,
      wordId,
      strength: stage,
      lastSeenAt: now,
      nextReviewAt: null,
      reviewStage: stage,
      lastSeenLessonOrder: lessonOrder,
      dueLessonOrder: lessonOrder + gap,
      lapses: correct ? 0 : 1,
    });
    return stage;
  }

  const current = rows[0];
  const effectiveOrder = Math.max(lessonOrder, current.lastSeenLessonOrder ?? 0);

  // Ранний повтор закрепляет слово, но не ускоряет расписание.
  if (correct && current.dueLessonOrder !== null && lessonOrder < current.dueLessonOrder) {
    await connection.update(userProgress).set({
      strength: current.reviewStage,
      lastSeenAt: now,
      reviewStage: current.reviewStage,
      lastSeenLessonOrder: current.lastSeenLessonOrder,
      dueLessonOrder: current.dueLessonOrder,
      lapses: current.lapses,
    }).where(progressKey);
    return current.reviewStage;
  }
  let stage = current.reviewStage;
  let lapses = current.lapses;
  let gap: number;

  if (correct) {
    gap = REVIEW_INTERVALS[Math.min(stage, REVIEW_INTERVALS.length - 1)];
    stage = Math.min(stage + 1, 5);
  } else {
    stage = 0;
    lapses += 1;
    gap = REVIEW_INTERVALS[0];
  }

  await connection
    .update(userProgress)
    .set({
      strength: stage,
      lastSeenAt: now,
      reviewStage: stage,
      lastSeenLessonOrder: effectiveOrder,
      dueLessonOrder: effectiveOrder + gap,
      lapses,
    })
    .where(progressKey);

  return stage;
}

// Слова, которые пора повторить на уроке с номером lessonOrder.
// Просроченные идут первыми (как в Anki).
export async function getDueWords(
  deviceId: string,
  lessonOrder: number,
  limit: number = 6,
  excludeWordIds: number[] = []
) {
  const rows = await db
    .select({ word: words })
    .from(userProgress)
    .innerJoin(words, eq(userProgress.wordId, words.id))
    .where(
      and(
        eq(userProgress.deviceId, deviceId),
        lte(userProgress.dueLessonOrder, lessonOrder),
        excludeWordIds.length > 0 ? notInArray(userProgress.wordId, excludeWordIds) : undefined
      )
    )
    .groupBy(words.id)
    .orderBy(asc(min(userProgress.dueLessonOrder)))
    .limit(limit);

  return rows.map((r) => r.word);
}

// Вернуть прогресс устройства по словам.
export async function getProgress(deviceId: string) {
  return db
    .select()
    .from(userProgress)
    .where(eq(userProgress.deviceId, deviceId));
}
