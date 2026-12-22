'use client'

import { useState } from 'react'

// Упражнение 5: собери предложение из слов.
// Слова выбираются нажатием (работает и на телефоне, и на компьютере):
// нажал на слово внизу — оно встало в предложение; нажал на слово
// в предложении — вернулось обратно.
type Props = {
	ru: string
	blocks: string[]
	answer: string
	initialAnswer?: string[]
	checked: boolean
	onAnswerChange: (blocks: string[]) => void
}

type Block = { id: string; label: string }

export default function BuildSentenceExercise({
	ru,
	blocks,
	answer,
	initialAnswer,
	checked,
	onAnswerChange
}: Props) {
	const [placed, setPlaced] = useState<Block[]>(() => {
		const available = blocks.map((label, i) => ({ id: `b-${i}`, label }))
		const restored: Block[] = []
		for (const label of initialAnswer ?? []) {
			const index = available.findIndex(block => block.label === label)
			if (index !== -1) restored.push(...available.splice(index, 1))
		}
		return restored
	})
	const [bank, setBank] = useState<Block[]>(() =>
		blocks.map((label, i) => ({ id: `b-${i}`, label }))
			.filter(block => !placed.some(word => word.id === block.id))
	)

	function addWord(block: Block) {
		if (checked) return
		const next = [...placed, block]
		setPlaced(next)
		setBank(prev => prev.filter(b => b.id !== block.id))
		onAnswerChange(next.map(b => b.label))
	}

	function removeWord(id: string) {
		if (checked) return
		const block = placed.find(b => b.id === id)
		if (!block) return
		const next = placed.filter(b => b.id !== id)
		setPlaced(next)
		setBank(prev =>
			[...prev, block].sort((a, b) =>
				a.id.localeCompare(b.id, undefined, { numeric: true })
			)
		)
		onAnswerChange(next.map(b => b.label))
	}

	return (
		<div className="flex flex-col gap-5">
			<p className="text-muted text-sm">Собери предложение</p>
			<p className="text-center text-sm text-muted">{ru}</p>

			{/* Собранное предложение */}
			<div
				dir="rtl"
				className={[
					'flex min-h-[84px] flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-3',
					checked ? 'border-black/10' : 'border-emerald-deep/30'
				].join(' ')}
			>
				{placed.length === 0 ? (
					<span
						dir="ltr"
						className="text-sm text-muted"
					>
						Нажимай на слова ниже по порядку
					</span>
				) : (
					placed.map(b => (
						<button
							key={b.id}
							type="button"
							disabled={checked}
							onClick={() => removeWord(b.id)}
							className="tap ar rounded-2xl border-2 border-emerald-deep/40 bg-emerald-deep/5 px-4 py-2.5 text-2xl text-ink"
						>
							{b.label}
						</button>
					))
				)}
			</div>

			{/* Слова для выбора */}
			<div
				dir="rtl"
				className="flex flex-wrap items-center justify-center gap-2"
			>
				{bank.map(b => (
					<button
						key={b.id}
						type="button"
						disabled={checked}
						onClick={() => addWord(b)}
						className="tap ar rounded-2xl border-2 border-black/10 bg-card px-4 py-2.5 text-2xl shadow-sm disabled:opacity-40"
					>
						{b.label}
					</button>
				))}
			</div>

			{checked && (
				<p className="ar text-center text-lg text-muted">
					Правильно:{' '}
					<span className="text-emerald-deep font-semibold">{answer}</span>
				</p>
			)}
		</div>
	)
}
