import Image from 'next/image'
import BottomNav from '@/components/BottomNav'

const shields = {
	copper: 'Медная', bronze: 'Бронзовая', silver: 'Серебряная', gold: 'Золотая',
	sapphire: 'Сапфировая', emerald: 'Изумрудная', ruby: 'Рубиновая', diamond: 'Алмазная'
}

export default function Leagues() {
	return (
		<main className="relative min-h-dvh px-5 pt-6 pb-[calc(112px+env(safe-area-inset-bottom))]">
			<div className="pattern pointer-events-none absolute inset-0" />
			<header className="relative rounded-3xl bg-emerald-deep p-6 text-white">
				<div className="flex items-center justify-between">
					<h1 className="text-3xl font-extrabold">Лиги</h1>
					<span className="rounded-full bg-amber-200 px-3 py-1 text-sm font-bold text-emerald-dark">Скоро</span>
				</div>
				<p className="mt-3 text-sm">Еженедельные соревнования откроются позже. Пока можно посмотреть все восемь щитов.</p>
			</header>
			<ul className="relative mt-5 grid grid-cols-2 gap-3">
				{Object.entries(shields).map(([slug, name]) => (
					<li key={slug} className="flex flex-col items-center gap-2 rounded-3xl bg-card p-4 text-sm font-bold text-emerald-dark shadow-sm">
						<Image src={`/badges/${slug}.webp`} width={112} height={112} alt="" unoptimized />
						{name}
					</li>
				))}
			</ul>
			<BottomNav active="leagues" />
		</main>
	)
}
