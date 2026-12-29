"use client";

import { useEffect, useState } from "react";
import BottomNav from "@/components/BottomNav";
import { getDeviceId, apiGet, apiPost } from "@/lib/client";

type Stats = {
  streak: number;
  xp: number;
  gems: number;
  freezeCount: number;
  totalLessons: number;
  completedLessons: number[];
};

export default function Profile() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const id = getDeviceId();
    const s = await apiGet<Stats>(`/api/stats?deviceId=${id}`);
    setStats(s);
  }

  useEffect(() => {
    load();
  }, []);

  async function buyFreeze() {
    try {
      await apiPost("/api/shop/freeze", { deviceId: getDeviceId() });
      setMsg("Заморозка куплена! ❄️");
      load();
    } catch {
      setMsg("Недостаточно гемов (нужно 50).");
    }
  }

  async function resetProgress() {
    if (!confirm("Сбросить весь прогресс и начать с первого урока?")) return;
    await apiPost("/api/session/reset", { deviceId: getDeviceId() });
    localStorage.removeItem("harf_map_visited");
    setMsg("Прогресс сброшен. Можно начинать заново!");
    load();
  }

  if (!stats) return null;

  return (
    <main className="relative min-h-dvh px-5 pt-8 pb-[calc(112px+env(safe-area-inset-bottom))]">
      <div className="pattern pointer-events-none absolute inset-0" />
      <div className="relative z-10">
        <div className="mt-6 flex flex-col items-center gap-3">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-deep text-3xl font-bold text-white shadow-md">
            С
          </div>
          <h1 className="text-xl font-bold">Профиль</h1>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-3">
          <StatCard icon="🔥" label="Стрик" value={stats.streak} />
          <StatCard icon="⭐" label="XP" value={stats.xp} />
          <StatCard icon="💎" label="Гемы" value={stats.gems} />
          <StatCard icon="❄️" label="Заморозки" value={stats.freezeCount} />
        </div>

        <div className="mt-6 rounded-2xl bg-card p-5 shadow-sm">
          <h2 className="font-semibold">Заморозка стрика</h2>
          <p className="mt-1 text-sm text-muted">
            Пропустишь день — стрик не сгорит. Стоит 50 гемов.
          </p>
          <button
            onClick={buyFreeze}
            className="tap btn-primary mt-4 w-full rounded-2xl bg-brass px-6 py-3 font-semibold text-white"
          >
            Купить за 50 💎
          </button>
          {msg && <p className="mt-3 text-sm text-emerald-deep">{msg}</p>}
        </div>

        <p className="mt-6 text-center text-xs text-muted">
          Пройдено уроков: {stats.completedLessons.length} из {stats.totalLessons}
        </p>

        <button
          onClick={resetProgress}
          className="tap mt-4 w-full rounded-2xl border-2 border-error/40 px-6 py-3 text-sm font-semibold text-error"
        >
          Начать заново
        </button>
      </div>
      <BottomNav active="profile" />
    </main>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: string;
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-2xl bg-card p-4 shadow-sm">
      <div className="text-2xl">{icon}</div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  );
}
