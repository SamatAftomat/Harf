"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getDeviceId, apiGet, apiPost } from "@/lib/client";
import type { AnswerFeedback, ChoiceExercise } from "@/lib/exercise-types";

type Q = Extract<ChoiceExercise, { type: "translate" }>;

export default function Onboarding() {
  const router = useRouter();
  const [phase, setPhase] = useState<"intro" | "test" | "done">("intro");
  const [questions, setQuestions] = useState<Q[]>([]);
  const [attemptId, setAttemptId] = useState("");
  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<AnswerFeedback | null>(null);
  const checked = feedback !== null;
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  const [startLesson, setStartLesson] = useState(1);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Если уже есть прогресс — можно сразу на карту
    const id = getDeviceId();
    if (localStorage.getItem("harf_map_visited")) {
      router.replace("/learn");
      return;
    }
    apiGet<{ startLesson: number; completedLessons: number[] }>(
      `/api/stats?deviceId=${id}`
    )
      .then((s) => {
        if (s.completedLessons.length > 0) router.replace("/learn");
        else setReady(true);
      })
      .catch(() => setReady(true));
  }, [router]);

  async function startTest() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await apiGet<{ attemptId: string; questions: Q[] }>(
        `/api/level-test/submit?deviceId=${encodeURIComponent(getDeviceId())}`
      );
      if (!res.attemptId || !res.questions.length) throw new Error("no questions");
      setQuestions(res.questions);
      setAttemptId(res.attemptId);
      setPhase("test");
    } catch {
      setError("Не удалось загрузить тест. Попробуй ещё раз.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function check() {
    if (!selected || checked || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await apiPost<AnswerFeedback>("/api/level-test/submit", {
        action: "answer", attemptId, deviceId: getDeviceId(),
        exerciseId: questions[idx].id, response: selected
      });
      setFeedback(response);
      if (typeof response.submitted === "string") setSelected(response.submitted);
    } catch {
      setError("Не удалось проверить ответ. Попробуй ещё раз.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function next() {
    if (pending.current || !checked) return;
    if (idx + 1 < questions.length) {
      setIdx(idx + 1);
      setSelected(null);
      setFeedback(null);
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await apiPost<{ startLesson: number }>("/api/level-test/submit", {
        action: "finish", attemptId, deviceId: getDeviceId()
      });
      setStartLesson(res.startLesson);
      setPhase("done");
    } catch {
      setError("Не удалось сохранить результат. Попробуй ещё раз.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (!ready) return null;

  if (phase === "intro") {
    return (
      <main className="relative flex min-h-dvh flex-col items-center justify-center px-5 py-10 text-center">
        <div className="pattern pointer-events-none absolute inset-0" />

        <div className="relative z-10 flex w-full max-w-sm flex-col items-center gap-5">
          <div
            className="flex h-24 w-24 items-center justify-center rounded-3xl bg-emerald-deep shadow-lg"
            aria-label="Harf"
          >
            <span className="ar text-4xl font-bold text-white">حرف</span>
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-bold leading-tight">
              Добро пожаловать в Harf
            </h1>
            <p className="text-muted">
              Здесь ты учишься читать и говорить по-арабски — с самого нуля,
              маленькими шагами.
            </p>
          </div>

          <ul className="w-full space-y-3 rounded-3xl border-2 border-black/10 bg-card px-5 py-4 text-left">
            <li className="flex gap-3">
              <span className="text-emerald-deep">◆</span>
              <span className="text-sm">
                Короткие уроки: несколько новых слов за раз, без перегруза
              </span>
            </li>
            <li className="flex gap-3">
              <span className="text-emerald-deep">◆</span>
              <span className="text-sm">
                Настоящая лексика: приветствия, знакомство, числа, быт
              </span>
            </li>
            <li className="flex gap-3">
              <span className="text-emerald-deep">◆</span>
              <span className="text-sm">
                Повторения приходят сами — слова остаются в памяти
              </span>
            </li>
            <li className="flex gap-3">
              <span className="text-emerald-deep">◆</span>
              <span className="text-sm">
                Прогресс видно на карте уроков и в профиле
              </span>
            </li>
          </ul>

          <p className="rounded-2xl bg-brass/10 px-4 py-3 text-left text-xs text-muted">
            Harf в активной разработке: часть уроков и функций ещё в работе,
            поэтому кое-что может меняться между визитами.
          </p>

          <div className="flex w-full flex-col gap-3">
            <button
              onClick={startTest}
              disabled={busy}
              className="w-full rounded-2xl bg-emerald-deep px-6 py-4 text-lg font-semibold text-white shadow-md active:scale-[0.98] transition"
            >
              {busy ? "Загрузка…" : "Начать тест"}
            </button>
            <button
              onClick={() => router.push("/learn")}
              className="text-sm text-muted underline"
            >
              Пропустить тест
            </button>
          </div>
          {error && <p role="alert" className="text-sm text-error">{error}</p>}
        </div>
      </main>
    );
  }

  if (phase === "test") {
    const q = questions[idx];
    return (
      <main className="flex min-h-dvh flex-col px-5 py-8">
        <div className="mb-6 h-2 w-full overflow-hidden rounded-full bg-black/10">
          <div
            className="h-full bg-brass transition-all"
            style={{ width: `${((idx + 1) / questions.length) * 100}%` }}
          />
        </div>
        <p className="text-muted mb-4 text-sm">
          Вопрос {idx + 1} из {questions.length}
        </p>
        <div className="ar mb-6 text-center text-4xl font-semibold">{q.promptAr}</div>
        <div className="grid grid-cols-1 gap-3">
          {q.options.map((opt) => {
            const isSel = selected === opt;
            const isCorrect = checked && opt === feedback?.correctAnswer;
            const isWrong = checked && isSel && opt !== feedback?.correctAnswer;
            return (
              <button
                key={opt}
                disabled={checked || busy}
                onClick={() => setSelected(opt)}
                className={[
                  "rounded-2xl border-2 px-4 py-3.5 text-left text-lg transition",
                  isCorrect
                    ? "border-success bg-success/10 text-success"
                    : isWrong
                      ? "border-error bg-error/10 text-error"
                      : isSel
                        ? "border-emerald-deep bg-emerald-deep/5"
                        : "border-black/10 bg-card",
                ].join(" ")}
              >
                {opt}
              </button>
            );
          })}
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
        <div className="mt-auto pt-6">
          {!checked ? (
            <button
              disabled={!selected || busy}
              onClick={check}
              className="w-full rounded-2xl bg-emerald-deep px-6 py-4 text-lg font-semibold text-white disabled:opacity-40"
            >
              Проверить
            </button>
          ) : (
            <button
              onClick={next}
              disabled={busy}
              className="w-full rounded-2xl bg-brass px-6 py-4 text-lg font-semibold text-white"
            >
              Дальше
            </button>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <div className="pattern pointer-events-none absolute inset-0" />
      <div className="relative z-10 flex flex-col items-center gap-6">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-success/15 text-3xl text-success">
          ✓
        </div>
        <h2 className="text-2xl font-bold">Готово!</h2>
        <p className="text-muted">
          Твой стартовый урок — <b className="text-emerald-deep">№{startLesson}</b>.
        </p>
        <button
          onClick={() => router.push("/learn")}
          className="w-full rounded-2xl bg-emerald-deep px-6 py-4 text-lg font-semibold text-white"
        >
          К карте уроков
        </button>
      </div>
    </main>
  );
}
