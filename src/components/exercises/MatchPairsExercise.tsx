'use client'

import { useState } from 'react'

// Упражнение 3: соедини пары. 5 арабских слов слева, 5 русских справа вразброс.
type Pair = {
	wordId: number
	ar: string
	arPlain: string
	ru: string
}

type Props = {
	pairs: Pair[]
	onComplete: (result: { correct: boolean; wrongWordIds: number[] }) => void
}

function shuffle<T>(arr: T[]): T[] {
	const a = [...arr]
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1))
		;[a[i], a[j]] = [a[j], a[i]]
	}
	return a
}

export default function MatchPairsExercise({ pairs, onComplete }: Props) {
	const [ruOrder] = useState(() => shuffle(pairs))
	const [selectedAr, setSelectedAr] = useState<number | null>(null)
	const [matched, setMatched] = useState<number[]>([])
	const [wrongWordIds, setWrongWordIds] = useState<number[]>([])
	const [wrongFlash, setWrongFlash] = useState<number | null>(null)
	const [finished, setFinished] = useState(false)

	function pickRu(ruWordId: number) {
		if (selectedAr === null || matched.includes(ruWordId) || finished) return

		if (selectedAr === ruWordId) {
			const next = [...matched, ruWordId]
			setMatched(next)
			setSelectedAr(null)
			if (next.length === pairs.length) {
				setFinished(true)
				// Реальный результат: упражнение считается верным,
				// только если не было ни одной ошибки.
				onComplete({ correct: wrongWordIds.length === 0, wrongWordIds })
			}
		} else {
			// Ошибка: запоминаем слово и даём понять, что пара не подошла.
			setWrongWordIds(ids =>
				ids.includes(selectedAr) ? ids : [...ids, selectedAr]
			)
			setWrongFlash(ruWordId)
			setTimeout(() => setWrongFlash(null), 600)
			setSelectedAr(null)
		}
	}

	return (
		<div className="flex flex-col gap-5">
			<div className="flex items-center justify-between">
				<p className="text-sm text-muted">Соедини пары</p>
				<p
					className="text-sm font-semibold text-emerald-deep"
					aria-live="polite"
				>
					{matched.length} из {pairs.length}
				</p>
			</div>

			<div className="grid grid-cols-2 gap-3">
				<div className="flex flex-col gap-3">
					{pairs.map(p => {
						const done = matched.includes(p.wordId)
						const active = selectedAr === p.wordId
						const wrong = wrongWordIds.includes(p.wordId)
						return (
							<button
								key={p.wordId}
								disabled={done}
								onClick={() => setSelectedAr(p.wordId)}
								className={[
									'tap ar rounded-2xl border-2 px-3 py-3 text-2xl',
									done
										? 'border-success bg-success/10 text-success opacity-70'
										: wrong
											? 'border-error/50 bg-error/5'
											: active
												? 'border-emerald-deep bg-emerald-deep/10'
												: 'border-black/10 bg-card hover:border-emerald-deep/40'
								].join(' ')}
							>
								{p.ar}
							</button>
						)
					})}
				</div>
				<div className="flex flex-col gap-3">
					{ruOrder.map(p => {
						const done = matched.includes(p.wordId)
						const flash = wrongFlash === p.wordId
						return (
							<button
								key={p.wordId}
								disabled={done}
								onClick={() => pickRu(p.wordId)}
								className={[
									'tap rounded-2xl border-2 px-3 py-3 text-base',
									done
										? 'border-success bg-success/10 text-success opacity-70'
										: flash
											? 'border-error bg-error/10 text-error'
											: 'border-black/10 bg-card hover:border-emerald-deep/40'
								].join(' ')}
							>
								{p.ru}
							</button>
						)
					})}
				</div>
			</div>
		</div>
	)
}
