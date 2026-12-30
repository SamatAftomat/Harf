'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import BottomNav from '@/components/BottomNav'
import Image from 'next/image'
import { apiPost, getDeviceId } from '@/lib/client'
import type { LessonType } from '@/lib/exercise-types'

type Lesson = {
	id: number
	type: LessonType
	title: string
	topic: string
	hasContent: boolean
}

type Session = {
	lessons: Lesson[]
	stats: { streak: number; xp: number; gems: number; completedLessons: number[] }
}

const offsets = [0, 60, 76, 0, -76, -60, 0]
const labels = { review: 'Закрепление', pairs: 'Пары', master: 'Мастер-тест' }

function center(view: HTMLElement, target: HTMLElement, animate = false) {
	const distance = target.getBoundingClientRect().top + target.offsetHeight / 2
		- view.getBoundingClientRect().top - view.clientHeight / 2
	const smooth = animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
	view.scrollBy({ top: distance, behavior: smooth ? 'smooth' : 'instant' })
}

export default function LearnMap() {
	const [session, setSession] = useState<Session | null>(null)
	const [failed, setFailed] = useState(false)
	const [direction, setDirection] = useState('')
	const viewport = useRef<HTMLDivElement>(null)
	const focusLesson = useRef<HTMLDivElement>(null)

	useEffect(() => {
		let active = true
		apiPost<Session>('/api/session/start', {})
			.then(data => {
				if (!data.lessons.length) throw new Error()
				if (active) {
					localStorage.setItem(`harf_map_visited:${getDeviceId()}`, '1')
					setSession(data)
				}
			})
			.catch(() => { if (active) setFailed(true) })
		return () => { active = false }
	}, [])

	useLayoutEffect(() => {
		const view = viewport.current
		const target = focusLesson.current
		if (!view || !target) return
		center(view, target)
		const onScroll = () => {
			const y = target.getBoundingClientRect().top - view.getBoundingClientRect().top + target.offsetHeight / 2
			setDirection(y < 64 ? '↑' : y > view.clientHeight - 100 ? '↓' : '')
		}
		let previousHeight = view.clientHeight
		const resize = new ResizeObserver(() => {
			const previousCenter = view.getBoundingClientRect().top + previousHeight / 2
			const targetCenter = target.getBoundingClientRect().top + target.offsetHeight / 2
			if (previousHeight !== view.clientHeight && Math.abs(targetCenter - previousCenter) < 80) center(view, target)
			previousHeight = view.clientHeight
			onScroll()
		})
		resize.observe(view)
		view.addEventListener('scroll', onScroll)
		return () => {
			resize.disconnect()
			view.removeEventListener('scroll', onScroll)
		}
	}, [session])

	if (!session) return (
		<main className="grid min-h-dvh place-items-center text-emerald-deep">
			{failed ? <button onClick={() => location.reload()}>Повторить загрузку карты</button> : 'Загружаем карту…'}
		</main>
	)

	const { lessons, stats } = session
	const completed = new Set(stats.completedLessons)
	const available = lessons.filter(l => l.hasContent)
	const current = available.find(l => !completed.has(l.id))
	const focus = current ?? available.at(-1)
	const groups = new Map<string, Lesson[]>()
	for (const lesson of lessons) {
		if (!groups.has(lesson.topic)) groups.set(lesson.topic, [])
		groups.get(lesson.topic)!.push(lesson)
	}

	return (
		<main className="relative h-dvh overflow-hidden">
			<div className="pattern pointer-events-none absolute inset-0" />
			<header className="absolute inset-x-0 top-0 z-30 flex h-16 items-center justify-between bg-card/95 px-4 text-sm font-bold text-emerald-dark shadow-sm backdrop-blur">
				<span aria-label="Серия">🔥 {stats.streak}</span>
				<span>⭐ {stats.xp} XP</span>
				<span aria-label="Кристаллы">💎 {stats.gems}</span>
			</header>
			<div ref={viewport} className="relative h-full overflow-y-auto overscroll-contain px-4 pb-[50dvh] pt-[max(80px,calc(50dvh-208px))]">
				{Array.from(groups, ([topic, items], index) => {
					const count = items.filter(item => completed.has(item.id)).length
					const reading = ['quran', 'fatiha', 'ikhlas'].includes(topic)
					const title = items[0].title.split(' · ')[0]
					return (
						<section key={topic} aria-label={title} className="mb-20">
							<div className={`flex h-28 items-center gap-3 rounded-3xl bg-gradient-to-br from-emerald-deep to-emerald-dark px-5 text-white shadow-[0_5px_0_#10332b] ${reading ? "ring-2 ring-brass" : ""}`}>
								<div className="min-w-0 flex-1">
									<div className="flex items-center justify-between text-xs font-bold text-amber-200">
										<span>Тема {index + 1} {count === items.length && '★'}</span>
										<span>{count} / {items.length}</span>
									</div>
									<h2 className="my-1 text-lg leading-tight font-extrabold">{title}</h2>
									{reading && <p className="mb-1 text-[11px] text-amber-100">Предварительный разбор</p>}
									<div className="h-2 overflow-hidden rounded-full bg-white/20">
										<div className="h-full rounded-full bg-brass-light" style={{ width: `${100 * count / items.length}%` }} />
									</div>
								</div>
								<Image src={reading ? '/badges/practice.webp' : topic === 'dialogues' ? '/topics/greetings.webp' : `/topics/${topic}.webp`} width={92} height={92} unoptimized alt="" className="w-1/4 max-w-24" />
							</div>
							<div className="relative mt-10">
								{items.map((item, i) => {
									const done = completed.has(item.id)
									const active = current === item
									const locked = !done && !active
									const x = offsets[i]
									const next = offsets[i + 1]
									const size = item.type === 'master' ? 88 : 74
									const label = item.type === 'new' ? `Урок ${i + 1}` : labels[item.type]
									return (
										<div key={item.id} className="relative flex h-28 items-center justify-center" ref={focus === item ? focusLesson : undefined}>
											{i < items.length - 1 && (
												<svg aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 overflow-visible" width="180" height="112">
													<path d={`M${90+x} 0 C${90+x} 56 ${90+next} 56 ${90+next} 112`} stroke={done ? '#77ab96' : '#d6cbb7'} strokeWidth="8" fill="none" />
												</svg>
											)}
											<Link
												href={locked ? '#' : `/lesson/${item.id}`}
												prefetch={false}
												onClick={locked ? event => event.preventDefault() : undefined}
												aria-disabled={locked}
												aria-current={active ? 'step' : undefined}
												aria-label={`${title}, ${label}, ${done ? 'пройден' : locked ? 'закрыт' : 'начать'}`}
												style={{ width: size, height: size, left: x }}
												className={`tap relative z-10 grid place-items-center rounded-full border-[3px] ${done
													? 'border-emerald-600 bg-emerald-100 shadow-[0_5px_0_#1f4e46]'
													: active ? 'border-brass bg-amber-50 shadow-[0_5px_0_#a88120] ring-4 ring-brass/30'
													: 'border-white bg-stone-200 shadow-[0_5px_0_#c7c1b6]'}`}
											>
												<Image src={`/lessons/${item.type}.webp`} width={size-10} height={size-10} unoptimized alt="" className={locked ? 'opacity-65 saturate-50' : undefined} />
												{active ? (
													<span className="absolute -inset-2 rounded-full border-2 border-brass motion-safe:animate-pulse" />
												) : (
													<Image src={done ? '/lessons/done.webp' : '/lessons/lock.webp'} alt="" width={28} height={28} unoptimized className="absolute -right-2 -bottom-1 rounded-full bg-card shadow-sm" />
												)}
												<span className={`absolute whitespace-nowrap text-xs font-bold ${item.type === 'master' ? 'top-full mt-2' : x > 0 ? 'right-full mr-4' : 'left-full ml-4'} ${active ? 'rounded-xl bg-emerald-deep px-3 py-2 text-white' : 'text-muted'}`}>
													{label}
													{active && <span className="block text-amber-200">Начать</span>}
												</span>
											</Link>
										</div>
									)
								})}
							</div>
						</section>
					)
				})}
			</div>
			{direction && (
				<button
					className="absolute right-4 bottom-[calc(100px+env(safe-area-inset-bottom))] z-20 rounded-full bg-emerald-deep px-4 py-3 text-sm font-bold text-white shadow-lg"
					onClick={() => center(viewport.current!, focusLesson.current!, true)}
				>
					{direction} {current ? 'К уроку' : 'К финалу'}
				</button>
			)}
			<BottomNav active="learn" />
		</main>
	)
}
