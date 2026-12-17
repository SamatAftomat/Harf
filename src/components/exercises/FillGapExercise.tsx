'use client'

// Упражнение 2: заполни пропуск. Предложение с ___ и варианты внизу.
type Props = {
	arWithGap: string
	ru: string
	options: string[]
	answer: string
	selected: string | null
	onSelect: (v: string) => void
	checked: boolean
}

export default function FillGapExercise({
	arWithGap,
	ru,
	options,
	answer,
	selected,
	onSelect,
	checked
}: Props) {
	const parts = arWithGap.split('___')
	return (
		<div className="flex flex-col gap-5">
			<p className="text-muted text-sm">Заполни пропуск</p>
			<p className="text-center text-sm text-muted">{ru}</p>
			<div className="ar text-center text-3xl font-semibold py-3 leading-loose">
				{parts[0]}
				<span
					className={[
						'mx-1 inline-block min-w-[80px] border-b-2 px-2',
						selected
							? 'border-emerald-deep text-emerald-deep'
							: 'border-black/25 text-transparent'
					].join(' ')}
				>
					{selected || '____'}
				</span>
				{parts[1]}
			</div>
			<div className="flex flex-wrap justify-center gap-3">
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
								'tap option-card ar rounded-2xl border-2 px-4 py-2.5 text-2xl',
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
