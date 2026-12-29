import Image from 'next/image'
import Link from 'next/link'

const tabs = {
	learn: 'Обучение',
	practice: 'Практика',
	leagues: 'Лиги',
	profile: 'Профиль'
}

export default function BottomNav({ active }: { active: keyof typeof tabs }) {
	return (
		<nav aria-label="Разделы" className="fixed inset-x-0 bottom-0 z-40 mx-auto grid max-w-[480px] grid-cols-4 border-t border-black/5 bg-card px-2 pt-2 pb-[calc(8px+env(safe-area-inset-bottom))] shadow-[0_-4px_20px_#173a340a]">
			{Object.entries(tabs).map(([slug, label]) => (
				<Link key={slug} href={`/${slug}`} aria-current={active === slug ? 'page' : undefined}
					className={`tap flex flex-col items-center rounded-2xl py-1 text-[11px] font-bold ${active === slug ? 'bg-emerald-100 text-emerald-dark' : 'text-muted'}`}>
					<Image src={`/badges/${slug}.webp`} width={38} height={38} alt="" unoptimized />
					{label}
				</Link>
			))}
		</nav>
	)
}
