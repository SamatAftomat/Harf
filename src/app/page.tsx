"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getDeviceId, apiGet, apiPost } from "@/lib/client";

type Q = {
  wordId: number;
  ar: string;
  arPlain: string;
  options: string[];
  answer: string;
};

export default function Onboarding() {
  const router = useRouter();
  const [phase, setPhase] = useState<"intro" | "test" | "done">("intro");
  const [questions, setQuestions] = useState<Q[]>([]);
  const [idx, setIdx] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [startLesson, setStartLesson] = useState(1);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Если уже есть прогресс — можно сразу на карту
    const id = getDeviceId();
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
    const res = await apiGet<{ questions: Q[] }>("/api/level-test/submit");
    setQuestions(res.questions);
    setPhase("test");
  }

  function check() {
    if (!selected) return;
    setChecked(true);
    if (selected === questions[idx].answer) setCorrect((c) => c + 1);
  }

  async function next() {
    if (idx + 1 < questions.length) {
      setIdx(idx + 1);
      setSelected(null);
      setChecked(false);
      return;
    }
    const res = await apiPost<{ startLesson: number }>(
      "/api/level-test/submit",
      { deviceId: getDeviceId(), correct, total: questions.length }
    );
    setStartLesson(res.startLesson);
    setPhase("done");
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
              className="w-full rounded-2xl bg-emerald-deep px-6 py-4 text-lg font-semibold text-white shadow-md active:scale-[0.98] transition"
            >
              Начать тест
            </button>
            <button
              onClick={() => router.push("/learn")}
              className="text-sm text-muted underline"
            >
              Пропустить тест
            </button>
          </div>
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
        <div className="ar mb-6 text-center text-4xl font-semibold">{q.ar}</div>
        <div className="grid grid-cols-1 gap-3">
          {q.options.map((opt) => {
            const isSel = selected === opt;
            const isCorrect = checked && opt === q.answer;
            const isWrong = checked && isSel && opt !== q.answer;
            return (
              <button
                key={opt}
                disabled={checked}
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
        <div className="mt-auto pt-6">
          {!checked ? (
            <button
              disabled={!selected}
              onClick={check}
              className="w-full rounded-2xl bg-emerald-deep px-6 py-4 text-lg font-semibold text-white disabled:opacity-40"
            >
              Проверить
            </button>
          ) : (
            <button
              onClick={next}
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
