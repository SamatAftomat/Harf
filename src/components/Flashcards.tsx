'use client'

import { useState } from 'react'

// Флешкарты: знакомство с новыми словами урока перед упражнениями.
// Показываем арабское слово и перевод, листаем кнопкой «Продолжить».
type Card = {
	wordId: number
	ar: string
	arPlain: string
	ru: string
	tr?: string
}

type Props = {
	cards: Card[]
	onDone: () => void
}

// Подбираем размер шрифта по длине текста, чтобы длинные слова и фразы
// помещались на экране телефона и не вылезали за карточку.
function arabicSizeClass(text: string) {
	const len = text.trim().length
	if (len <= 8) return 'text-5xl'
	if (len <= 12) return 'text-4xl'
	if (len <= 20) return 'text-3xl'
	if (len <= 32) return 'text-2xl'
	return 'text-xl'
}

function russianSizeClass(text: string) {
	const len = text.trim().length
	if (len <= 30) return 'text-2xl'
	if (len <= 60) return 'text-xl'
	return 'text-lg'
}

export default function Flashcards({ cards, onDone }: Props) {
	const [i, setI] = useState(0)

	if (cards.length === 0) return null

	const card = cards[i]
	const isLast = i === cards.length - 1
	const batchStart = Math.floor(i / 3) * 3
	const batchEnd = Math.min(batchStart + 3, cards.length)
	const batchNumber = Math.floor(i / 3) + 1
	const batchCount = Math.ceil(cards.length / 3)

	function next() {
		if (!isLast) {
			setI(i + 1)
			return
		}
		onDone()
	}

	return (
		<div className="flex flex-1 flex-col">
			<div className="mb-4 flex items-center justify-between gap-3">
				<p className="text-sm text-muted">Новые слова</p>
				<p className="text-xs font-semibold text-emerald-deep">
					Порция {batchNumber} из {batchCount}
				</p>
			</div>

			<div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto py-2">
				<div
					key={card.wordId}
					className="animate-slide-up flex w-full max-w-full flex-col items-center gap-4 overflow-hidden rounded-3xl border-2 border-black/10 bg-card px-5 py-8 shadow-sm sm:px-6 sm:py-12"
				>
					<div
						className={`ar w-full break-words text-center font-semibold leading-loose text-ink ${arabicSizeClass(card.ar)}`}
					>
						{card.ar}
					</div>
					{card.tr && (
						<div className="w-full break-words text-center text-sm text-muted">
							{card.tr}
						</div>
					)}
					<div className="h-px w-16 shrink-0 bg-brass/40" />
					<div
						className={`w-full break-words text-center font-semibold text-emerald-deep ${russianSizeClass(card.ru)}`}
					>
						{card.ru}
					</div>
				</div>

				<p className="mt-5 shrink-0 text-sm text-muted">
					Карточка {i + 1} из {cards.length} · слова {batchStart + 1}–{batchEnd}
				</p>
			</div>

			<div className="pt-4">
				<button
					onClick={next}
					className="tap btn-primary w-full rounded-2xl bg-emerald-deep px-6 py-4 text-lg font-semibold text-white"
				>
					{isLast ? 'К упражнениям' : 'Продолжить'}
				</button>
			</div>
		</div>
	)
}
