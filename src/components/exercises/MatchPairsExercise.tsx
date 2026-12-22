'use client'

import { useEffect, useRef, useState } from 'react'
import type { PairExercise, PairFeedback, PairMove } from '@/lib/exercise-types'

// Отклик на соединение пары отображается сразу после нажатия.
type Props = {
	left: PairExercise['left']
	right: PairExercise['right']
	feedback?: PairFeedback
	onMove: (move: PairMove) => PairFeedback | undefined
}

export default function MatchPairsExercise({ left, right, feedback, onMove }: Props) {
	const [selectedAr, setSelectedAr] = useState<string | null>(null)
	const [wrongFlash, setWrongFlash] = useState<string | null>(null)
	const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
	const matched = feedback?.matched ?? []

	useEffect(() => () => {
		if (flashTimer.current !== null) clearTimeout(flashTimer.current)
	}, [])

	function pickRu(rightId: string) {
		if (selectedAr === null || feedback?.complete || matched.some(move => move.rightId === rightId)) return
		const response = onMove({ leftId: selectedAr, rightId })
		if (!response) return

		if (!response.matched.some(move => move.leftId === selectedAr && move.rightId === rightId)) {
			if (flashTimer.current !== null) clearTimeout(flashTimer.current)
			setWrongFlash(rightId)
			flashTimer.current = setTimeout(() => setWrongFlash(null), 600)
		}
		setSelectedAr(null)
	}

	return (
		<div className="flex flex-col gap-5">
			<div className="flex items-center justify-between">
				<p className="text-sm text-muted">Соедини пары</p>
				<p className="text-sm font-semibold text-emerald-deep" aria-live="polite">
					{matched.length} из {left.length}
				</p>
			</div>
			<div className="grid grid-cols-2 gap-3">
				<div className="flex flex-col gap-3">
					{left.map(pair => {
						const done = matched.some(move => move.leftId === pair.id)
						const active = selectedAr === pair.id
						const wrong = feedback?.wrongLeftIds.includes(pair.id)
						return (
							<button
								key={pair.id}
								disabled={done}
								onClick={() => setSelectedAr(pair.id)}
								className={[
									'tap ar rounded-2xl border-2 px-3 py-3 text-2xl',
									done
										? 'border-success bg-success/10 text-success opacity-70'
										: active
											? 'border-emerald-deep bg-emerald-deep/10'
											: wrong
												? 'border-error/50 bg-error/5'
												: 'border-black/10 bg-card hover:border-emerald-deep/40'
								].join(' ')}
							>
								{pair.ar}
							</button>
						)
					})}
				</div>
				<div className="flex flex-col gap-3">
					{right.map(pair => {
						const done = matched.some(move => move.rightId === pair.id)
						const flash = wrongFlash === pair.id
						return (
							<button
								key={pair.id}
								disabled={done}
								onClick={() => pickRu(pair.id)}
								className={[
									'tap rounded-2xl border-2 px-3 py-3 text-base',
									done
										? 'border-success bg-success/10 text-success opacity-70'
										: flash
											? 'border-error bg-error/10 text-error'
											: 'border-black/10 bg-card hover:border-emerald-deep/40'
								].join(' ')}
							>
								{pair.ru}
							</button>
						)
					})}
				</div>
			</div>
		</div>
	)
}

