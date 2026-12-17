'use client'

// Упражнение 1: выбор перевода. Арабское слово → 4 русских варианта.
type Props = {
	promptAr: string
	options: string[]
	answer: string
	selected: string | null
	onSelect: (v: string) => void
	checked: boolean
}

export default function TranslateExercise({
	promptAr,
	options,
	answer,
	selected,
	onSelect,
	checked
}: Props) {
	return (
		<div className="flex flex-col gap-5">
			<p className="text-muted text-sm">Выбери перевод</p>
			<div className="ar text-center text-4xl font-semibold py-3">
				{promptAr}
			</div>
			<div className="grid grid-cols-1 gap-3">
				{options.map(opt => {
					const isSelected = selected === opt
					const isCorrect = checked && opt === answer
					const isWrong = checked && isSelected && opt !== answer
					return (
						<button
							key={opt}
							disabled={checked}
							onClick={() => onSelect(opt)}
							className={[
								'tap option-card rounded-2xl border-2 px-4 py-3.5 text-left text-lg',
								isCorrect
									? 'border-success bg-success/10 text-success'
									: isWrong
										? 'border-error bg-error/10 text-error'
										: isSelected
											? 'border-emerald-deep bg-emerald-deep/5'
											: 'border-black/10 bg-card hover:border-emerald-deep/40'
							].join(' ')}
						>
							{opt}
						</button>
					)
				})}
			</div>
		</div>
	)
}
