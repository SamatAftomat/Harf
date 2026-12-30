'use client'

import Pronunciation from './Pronunciation'
import { passages, passageText } from '@/lib/readings'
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
	topic: string
	order: number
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

const hints: Record<string, string[]> = {
	numbers: ['كَمْ عُمْرُكَ؟ — Сколько тебе лет? Вопрос к мужчине. К женщине — كَمْ عُمْرُكِ؟', 'عُمْرِي — мой возраст. После этого слова можно назвать число.', 'عُمْرِي ثَمَانِيَةَ عَشَرَ عَامًا — Мне восемнадцать лет.'],
	home: ['أَيْنَ تَسْكُنُ؟ — Где ты живёшь? أَسْكُنُ فِي قَازَانَ — Я живу в Казани.', 'فِي — в. Например, فِي الْبَيْتِ — в доме.'],
	food: ['هَلْ عِنْدَكَ مَاءٌ؟ — У тебя есть вода?', 'أُرِيدُ — я хочу. أُرِيدُ مَاءً — я хочу воды.', 'آكُلُ — я ем. أُرِيدُ أَنْ آكُلَ — я хочу есть.'],
	dialogues: ['أَيْنَ — где, مِنْ أَيْنَ — откуда. В ответ после فِي можно назвать город.', 'Мужчина скажет جَائِعٌ, а женщина — جَائِعَةٌ.', 'أَيْنَ — где, كَيْفَ — как. Так можно спросить о месте и о дороге.', 'لَا перед глаголом помогает выразить отрицание. أَفْهَمُ — понимаю, لَا أَفْهَمُ — не понимаю.']
}

export default function Flashcards({ cards, topic, order, onDone }: Props) {
	const [i, setI] = useState(0)

	if (cards.length === 0) return null

	const card = cards[i]
	const slot = (order - 1) % 7
	const passage = passages(topic)?.[slot]
	const note = hints[topic]?.[slot]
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

			<div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto py-2">
				<div
					key={card.wordId}
					className="animate-slide-up my-auto flex shrink-0 w-full max-w-full flex-col items-center gap-4 overflow-hidden rounded-3xl border-2 border-black/10 bg-card px-5 py-8 shadow-sm sm:px-6 sm:py-12"
				>
					<div
						className={`ar w-full break-words text-center font-semibold leading-loose text-ink ${arabicSizeClass(card.ar)}`}
					>
						{card.ar}
					</div>
					{!passage && <Pronunciation text={card.ar} auto upcoming={cards.slice(i+1, i+3).map(item => item.ar)} />}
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
					{passage && <div className="w-full rounded-2xl bg-sand p-3 text-center">
						<p className="text-xs font-bold text-emerald-deep">Коран · {passage.ref}{passage.ref === '103:3' && ' · начало аята'}</p>
						<p lang="ar" className="ar my-2 text-xl">{passageText(passage)}</p>
						<p className="text-sm">{passage.meaning}</p>
						<p className="mt-2 text-xs text-muted">Предварительный разбор · ожидает проверки преподавателем</p>
					</div>}
					{note && i === 0 && <p className="rounded-2xl bg-sand p-3 text-sm leading-7">{note}</p>}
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
