'use client'

import { useEffect, useState } from 'react'
import BottomNav from '@/components/BottomNav'
import { getDeviceId, apiGet, apiPost } from '@/lib/client'

type Stats = {
	telegramName: string
	nickname: string
	streak: number
	xp: number
	gems: number
	freezeCount: number
	totalLessons: number
	completedLessons: number[]
	vocabulary: number
	accuracy: number | null
	dates: string[]
}

export default function Profile() {
	const [stats, setStats] = useState<Stats | null>(null)
	const [message, setMessage] = useState('')
	const [editing, setEditing] = useState(false)
	const [name, setName] = useState('')
	const [busy, setBusy] = useState(false)

	async function load() {
		const data = await apiGet<Stats>('/api/stats?profile=1')
		setStats(data)
		setName(data.nickname)
	}

	useEffect(() => {
		load().catch(() => setMessage('Не удалось загрузить профиль'))
	}, [])

	async function change(action: 'name' | 'freeze' | 'reset') {
		if (busy || (action === 'reset' && !confirm('Удалить прогресс этого аккаунта на всех устройствах и начать заново?'))) return
		setBusy(true)
		setMessage('')
		try {
			if (action === 'name') {
				await apiPost('/api/stats', { nickname: name })
				setEditing(false)
			} else if (action === 'freeze') {
				await apiPost('/api/shop/freeze', {})
			} else {
				await apiPost('/api/session/reset', {})
				localStorage.removeItem(`harf_map_visited:${getDeviceId()}`)
			}
			await load()
			setMessage({ name: 'Имя сохранено', freeze: 'Заморозка куплена', reset: 'Прогресс сброшен' }[action])
		} catch {
			setMessage('Проверь подключение и обнови профиль')
		} finally {
			setBusy(false)
		}
	}

	if (!stats) return <main className="p-6">{message || 'Загружаем профиль…'}<BottomNav active="profile" /></main>

	const title = stats.nickname || stats.telegramName
	const count = stats.completedLessons.length
	const percent = stats.totalLessons ? Math.round(count / stats.totalLessons * 100) : 0
	const days = Array.from({ length: 7 }, (_, index) => new Date(Date.now() - (6 - index) * 86400000))
	const cards = [
		['🔥', 'Серия дней', stats.streak], ['⭐', 'Всего XP', stats.xp],
		['📖', 'Слов в словаре', stats.vocabulary], ['🎯', 'Точность', stats.accuracy === null ? '—' : stats.accuracy + '%']
	]

	return (
		<main className="relative min-h-dvh px-5 pt-6 pb-[calc(112px+env(safe-area-inset-bottom))]">
			<div className="pattern pointer-events-none absolute inset-0" />
			<div className="relative space-y-4">
				<header className="rounded-3xl bg-gradient-to-br from-emerald-deep to-emerald-dark p-5 text-white shadow-[0_5px_0_#10332b]">
					<div className="flex items-center gap-4">
						<div className="grid size-16 shrink-0 place-items-center rounded-full border-2 border-brass-light bg-card text-3xl font-extrabold text-emerald-deep">
							{Array.from(title)[0].toUpperCase()}
						</div>
						<div className="min-w-0">
							<p className="text-xs font-bold text-amber-200">Telegram · Курс A1</p>
							<h1 className="truncate text-2xl font-extrabold" dir="auto">{title}</h1>
							<button className="text-sm underline underline-offset-4" onClick={() => setEditing(!editing)}>Изменить имя</button>
						</div>
					</div>
					{editing && <form className="mt-4" onSubmit={event => { event.preventDefault(); void change('name') }}>
						<input aria-label="Псевдоним" className="w-full rounded-xl bg-card p-3 text-ink" dir="auto" maxLength={32}
							value={name} onChange={event => setName(event.target.value)} placeholder={stats.telegramName} />
						<p className="my-2 text-xs">Оставь поле пустым, чтобы использовать имя из Telegram.</p>
						<button disabled={busy} className="rounded-xl bg-amber-200 px-4 py-2 font-bold text-emerald-dark">Сохранить</button>
					</form>}
					<div className="mt-6 flex justify-between text-sm font-bold">
						<span>{count} из {stats.totalLessons} уроков</span><span>{percent}%</span>
					</div>
					<div className="mt-2 h-2 overflow-hidden rounded-full bg-white/20">
						<div className="h-full rounded-full bg-brass-light" style={{ width: percent + '%' }} />
					</div>
				</header>
				<div className="grid grid-cols-2 gap-3 pt-1">
					{cards.map(([icon, label, value]) => <div key={label} className="rounded-2xl bg-card p-4 shadow-sm">
						<div className="flex items-center gap-2 text-xl font-extrabold text-emerald-deep">{icon} {value}</div>
						<p className="mt-1 text-xs text-muted">{label}</p>
					</div>)}
				</div>
				<section className="rounded-3xl bg-card p-4 shadow-sm">
					<h2 className="font-bold">Последние 7 дней</h2>
					<div className="mt-3 grid grid-cols-7">
						{days.map(day => {
							const date = day.toISOString().slice(0, 10)
							const studied = stats.dates.includes(date)
							return <div key={date} className="text-center text-xs">
								{day.toLocaleDateString('ru', { weekday: 'short', timeZone: 'UTC' })}
								<div aria-label={date + (studied ? ' урок пройден' : '')} className={`mx-auto mt-2 grid size-8 place-items-center rounded-full font-bold ${studied ? 'bg-emerald-deep text-white' : 'bg-sand text-muted'}`}>
									{studied ? '✓' : day.getUTCDate()}
								</div>
							</div>
						})}
					</div>
				</section>
				<section className="rounded-3xl bg-card p-5 shadow-sm">
					<div className="flex justify-between font-bold"><span>❄️ Заморозки · {stats.freezeCount}</span><span>💎 {stats.gems}</span></div>
					<p className="mt-2 text-sm text-muted">Заморозка сохранит серию, если пропустишь день.</p>
					<button disabled={busy || stats.gems < 50} onClick={() => change('freeze')} className="mt-4 w-full rounded-2xl bg-emerald-deep py-3 font-bold text-white disabled:opacity-50">Купить за 50 💎</button>
				</section>
				<button disabled={busy} onClick={() => change('reset')} className="w-full py-3 text-sm text-error">Начать заново</button>
			</div>
			{message && <button role="status" onClick={() => setMessage('')} className="fixed bottom-[calc(100px+env(safe-area-inset-bottom))] left-1/2 z-20 -translate-x-1/2 rounded-xl bg-emerald-dark p-3 text-sm text-white">{message} ×</button>}
			<BottomNav active="profile" />
		</main>
	)
}