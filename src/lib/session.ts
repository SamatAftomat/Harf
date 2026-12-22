import { db } from "@/db";
import { userStats, userProgress, words } from "@/db/schema";
import { eq, and, lte, asc, desc, min, notInArray, inArray, sql } from "drizzle-orm";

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

type ProgressRow = typeof userProgress.$inferSelect;

// Рассчитать новый интервал, сохраняя правило раннего повторения.
function progressAfterAnswer(current: ProgressRow | undefined, correct: boolean, lessonOrder: number) {
  if (!current) {
    const stage = correct ? 1 : 0;
    return {
      strength: stage,
      reviewStage: stage,
      lastSeenLessonOrder: lessonOrder,
      dueLessonOrder: lessonOrder + REVIEW_INTERVALS[0],
      lapses: correct ? 0 : 1,
    };
  }

  const effectiveOrder = Math.max(lessonOrder, current.lastSeenLessonOrder ?? 0);
  if (correct && current.dueLessonOrder !== null && lessonOrder < current.dueLessonOrder) {
    return {
      strength: current.reviewStage,
      reviewStage: current.reviewStage,
      lastSeenLessonOrder: current.lastSeenLessonOrder,
      dueLessonOrder: current.dueLessonOrder,
      lapses: current.lapses,
    };
  }
  const stage = correct ? Math.min(current.reviewStage + 1, 5) : 0;
  const gap = correct ? REVIEW_INTERVALS[Math.min(current.reviewStage, REVIEW_INTERVALS.length - 1)] : REVIEW_INTERVALS[0];
  return {
    strength: stage,
    reviewStage: stage,
    lastSeenLessonOrder: effectiveOrder,
    dueLessonOrder: effectiveOrder + gap,
    lapses: current.lapses + (correct ? 0 : 1),
  };
}

// Прогресс всех слов урока читаем и сохраняем двумя запросами в одной транзакции.
export async function updateStrengths(
  deviceId: string,
  results: Map<number, boolean>,
  lessonOrder: number,
  connection?: SessionDb
): Promise<Map<number, number>> {
  if (results.size === 0) return new Map();
  if (!connection) return db.transaction(tx => updateStrengths(deviceId, results, lessonOrder, tx));

  const rows = await connection.select().from(userProgress)
    .where(and(eq(userProgress.deviceId, deviceId), inArray(userProgress.wordId, [...results.keys()])))
    .orderBy(desc(userProgress.lastSeenAt), desc(userProgress.id));
  const byWord = new Map<number, ProgressRow[]>();
  for (const row of rows) {
    const sameWord = byWord.get(row.wordId) ?? [];
    sameWord.push(row);
    byWord.set(row.wordId, sameWord);
  }

  const now = new Date().toISOString();
  const values: typeof userProgress.$inferInsert[] = [];
  const stages = new Map<number, number>();
  for (const [wordId, correct] of results) {
    const existing = byWord.get(wordId) ?? [];
    const update = progressAfterAnswer(existing[0], correct, lessonOrder);
    const value = { deviceId, wordId, lastSeenAt: now, ...update };
    // У старых данных могут быть дубли: обновляем все записи этого слова.
    if (existing.length) {
      for (const row of existing) values.push({ id: row.id, ...value });
    } else {
      values.push(value);
    }
    stages.set(wordId, update.reviewStage);
  }

  await connection.insert(userProgress).values(values).onConflictDoUpdate({
    target: userProgress.id,
    set: {
      strength: sql`excluded.strength`,
      lastSeenAt: sql`excluded.last_seen_at`,
      reviewStage: sql`excluded.review_stage`,
      lastSeenLessonOrder: sql`excluded.last_seen_lesson_order`,
      dueLessonOrder: sql`excluded.due_lesson_order`,
      lapses: sql`excluded.lapses`,
    },
  });
  return stages;
}

export async function updateStrength(
  deviceId: string, wordId: number, correct: boolean, lessonOrder = 1, connection?: SessionDb
) {
  const stages = await updateStrengths(deviceId, new Map([[wordId, correct]]), lessonOrder, connection);
  return stages.get(wordId)!;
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
