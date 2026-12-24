'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { getDeviceId } from '@/lib/client'
import type { LessonType } from '@/lib/exercise-types'

type Lesson = {
	id: number
	level: string
	orderNum: number
	type: LessonType
	title: string
	topic: string
	hasContent: boolean
}

type Stats = {
	streak: number
	xp: number
	gems: number
	freezeCount: number
	startLesson: number
	completedLessons: number[]
}

export default function LearnMap() {
	const [lessons, setLessons] = useState<Lesson[]>([])
	const [stats, setStats] = useState<Stats | null>(null)
	const [loaded, setLoaded] = useState(false)

	useEffect(() => {
		const id = getDeviceId()
		fetch('/api/session/start', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ deviceId: id })
		})
			.then(r => r.json())
			.then(d => {
				setLessons(d.lessons)
				setStats(d.stats)
				setLoaded(true)
			})
	}, [])

	if (!loaded || !stats) return null

	// Текущий урок — первый непройденный с контентом; заглушки «Скоро»
	// в цепочке не участвуют.
	const contentLessons = lessons.filter(l => l.hasContent)
	const currentLesson = contentLessons.find(l => !stats.completedLessons.includes(l.id))
	const doneCount = contentLessons.filter(l => stats.completedLessons.includes(l.id)).length
	const fill = contentLessons.length > 0 ? doneCount / contentLessons.length : 0

	return (
		<main className="relative min-h-dvh pb-24">
			<div className="pattern pointer-events-none absolute inset-0" />

			{/* Верхняя панель со статистикой */}
			<header className="relative z-10 flex items-center justify-between gap-3 px-5 pt-6">
				<div className="flex items-center gap-2 rounded-2xl bg-card px-3 py-2 shadow-sm">
					<span>🔥</span>
					<span className="font-bold">{stats.streak}</span>
				</div>
				<div className="flex items-center gap-2 rounded-2xl bg-card px-3 py-2 shadow-sm">
					<span>⭐</span>
					<span className="font-bold">{stats.xp} XP</span>
				</div>
				<div className="flex items-center gap-2 rounded-2xl bg-card px-3 py-2 shadow-sm">
					<span>💎</span>
					<span className="font-bold">{stats.gems}</span>
				</div>
			</header>

			<div className="relative z-10 mt-6 flex flex-col items-center">
				<div className="text-3xl font-bold text-emerald-deep">
					{doneCount}{' '}
					<span className="text-lg text-muted">/ {contentLessons.length}</span>
				</div>
				<p className="mt-1 text-sm text-muted">Пройдено уроков</p>
				<div className="mt-3 h-2 w-48 overflow-hidden rounded-full bg-black/10">
					<div
						className="h-full bg-emerald-deep transition-all"
						style={{ width: `${fill * 100}%` }}
					/>
				</div>
			</div>

			{/* Путь уроков */}
			<div className="relative z-10 mt-8 flex flex-col items-center gap-5 px-5">
				{lessons.map((l, i) => {
					const done = stats.completedLessons.includes(l.id)
					const isCurrent = currentLesson?.id === l.id
					const locked =
						!done &&
						!isCurrent &&
						(!l.hasContent || l.orderNum > (currentLesson?.orderNum ?? 1))
					const offset = i % 2 === 0 ? '-translate-x-6' : 'translate-x-6'
					return (
						<div
							key={l.id}
							className={`flex flex-col items-center ${offset}`}
						>
							<Link
								href={locked ? '#' : `/lesson/${l.id}`}
								onClick={locked ? event => event.preventDefault() : undefined}
								aria-label={`${l.title}, ${done ? 'пройден' : locked ? 'закрыт' : 'начать'}`}
								aria-current={isCurrent ? 'step' : undefined}
								aria-disabled={locked}
								title={!l.hasContent ? 'Скоро' : undefined}
								className={[
									'tap relative flex h-20 w-20 items-center justify-center rounded-full border-2 shadow-md',
									done
										? 'border-emerald-deep/30 bg-emerald-50'
										: isCurrent
											? 'border-brass bg-card ring-4 ring-brass/30 motion-safe:animate-pulse-soft'
											: locked
												? 'border-black/5 bg-stone-100'
												: 'border-transparent bg-card'
								].join(' ')}
							>
								<Image
									src={`/lessons/${l.type}.webp`}
									alt="" width={72} height={72} unoptimized
									className={locked ? 'opacity-65 saturate-50' : undefined}
								/>
								{(done || locked) && (
									<Image
										src={done ? '/lessons/done.webp' : '/lessons/lock.webp'}
										alt="" width={30} height={30} unoptimized
										className="absolute -right-1 -bottom-1 rounded-full bg-card shadow-sm"
									/>
								)}
							</Link>
							<span className="mt-1 max-w-[120px] text-center text-xs text-muted">
								{l.hasContent ? l.title : 'Скоро'}
							</span>
						</div>
					)
				})}
			</div>

			<Link
				href="/profile"
				className="tap fixed bottom-5 left-1/2 z-20 -translate-x-1/2 rounded-2xl bg-emerald-deep px-8 py-3 font-semibold text-white shadow-lg"
			>
				Профиль
			</Link>
		</main>
	)
}
