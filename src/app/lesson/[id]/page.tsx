'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { getDeviceId, apiPost } from '@/lib/client'
import Flashcards from '@/components/Flashcards'
import TranslateExercise from '@/components/exercises/TranslateExercise'
import FillGapExercise from '@/components/exercises/FillGapExercise'
import MatchPairsExercise from '@/components/exercises/MatchPairsExercise'
import ChooseSpellingExercise from '@/components/exercises/ChooseSpellingExercise'
import BuildSentenceExercise from '@/components/exercises/BuildSentenceExercise'


type Exercise =
	| {
			id: string
			type: 'translate'
			wordId: number
			promptAr: string
			options: string[]
			answer: string
	  }
	| {
		id: string
		type: 'fill_gap'
		sentenceId: number
		wordId: number
			arWithGap: string
			ru: string
			options: string[]
			answer: string
	  }
	| {
			id: string
			type: 'match_pairs'
			pairs: {
				wordId: number
				ar: string
				arPlain: string
				ru: string
			}[]
	  }
	| {
			id: string
			type: 'choose_spelling'
			wordId: number
			promptRu: string
			options: string[]
			answer: string
	  }
	| {
		id: string
		type: 'build_sentence'
		sentenceId: number
		wordId: number
			ru: string
			blocks: string[]
			answer: string
	  }

type Lesson = { id: number; title: string; orderNum: number }

export default function LessonPage() {
	const params = useParams<{ id: string }>()
	const router = useRouter()
	const lessonId = Number(params.id)

	const [lesson, setLesson] = useState<Lesson | null>(null)
	const [exercises, setExercises] = useState<Exercise[]>([])
	const [cards, setCards] = useState<
		{ wordId: number; ar: string; arPlain: string; ru: string }[]
	>([])
	const [showCards, setShowCards] = useState(false)
	const [cardsIntroDone, setCardsIntroDone] = useState(false)
	const [nextLessonId, setNextLessonId] = useState<number | null>(null)
	const [idx, setIdx] = useState(0)
	const [selected, setSelected] = useState<string | null>(null)
	const [builtBlocks, setBuiltBlocks] = useState<string[]>([])
	const [checked, setChecked] = useState(false)
	const [isCorrect, setIsCorrect] = useState(false)
	const [correctCount, setCorrectCount] = useState(0)
	const [mascot, setMascot] = useState<'idle' | 'correct' | 'wrong'>('idle')
	const [finished, setFinished] = useState(false)
	const [result, setResult] = useState<{
		xpGain: number
		gemGain: number
		streak: number
	} | null>(null)
	const [error, setError] = useState(false)
	const [exitConfirm, setExitConfirm] = useState(false)

	useEffect(() => {
		fetch(`/api/lesson/${lessonId}?deviceId=${getDeviceId()}`)
			.then(r => {
				if (!r.ok) throw new Error('not found')
				return r.json()
			})
			.then(d => {
				if (!d.lesson || !Array.isArray(d.exercises))
					throw new Error('bad data')
				setLesson(d.lesson)
				setExercises(d.exercises)
				setCards(Array.isArray(d.cards) ? d.cards : [])
				setShowCards(Array.isArray(d.cards) && d.cards.length > 0)
			})
			.catch(() => setError(true))
	}, [lessonId])

	const current = exercises[idx]
	const progress = exercises.length > 0 ? (idx / exercises.length) * 100 : 0

	const wordId = useMemo(() => {
		if (!current) return undefined
		if (
			current.type === 'translate' ||
			current.type === 'choose_spelling' ||
			current.type === 'fill_gap' ||
			current.type === 'build_sentence'
		)
			return current.wordId
		return undefined
	}, [current])

	// Что показать в баннере при ошибке — явный правильный ответ.
	const correctAnswerForBanner = useMemo(() => {
		if (!current) return ''
		if (current.type === 'match_pairs') {
			return current.pairs.map(p => `${p.ar} — ${p.ru}`).join(' • ')
		}
		return current.answer
	}, [current])

	function check() {
		if (!current) return
		let correct = false
		if (current.type === 'match_pairs') return // проверяется внутри
		if (current.type === 'build_sentence') {
			correct = builtBlocks.join(' ') === current.answer
		} else {
			correct = selected === current.answer
		}
		setChecked(true)
		setIsCorrect(correct)
		setMascot(correct ? 'correct' : 'wrong')
		if (correct) setCorrectCount(c => c + 1)
		// Отправляем результат по слову (для силы слова)
		apiPost(`/api/lesson/${lessonId}/answer`, {
			deviceId: getDeviceId(),
			wordId,
			correct
		}).catch(() => {})
	}

	function next() {
		setMascot('idle')
		if (idx + 1 < exercises.length) {
			setIdx(idx + 1)
			setSelected(null)
			setBuiltBlocks([])
			setChecked(false)
			setIsCorrect(false)
			return
		}
		finish()
	}

	async function finish() {
		const res = await apiPost<{
			xpGain: number
			gemGain: number
			streak: number
		}>(`/api/lesson/${lessonId}/finish`, {
			deviceId: getDeviceId(),
			correctCount,
			total: exercises.length
		})
		// Определяем следующий урок до показа экрана, чтобы кнопка не появилась с задержкой
		let nextId: number | null = null
		try {
			const s = await apiPost<{
				lessons: { id: number }[]
				stats: { completedLessons: number[] }
			}>('/api/session/start', { deviceId: getDeviceId() })
			const done = s.stats.completedLessons
			const next = s.lessons.find(l => !done.includes(l.id))
			nextId = next ? next.id : null
		} catch {
			nextId = null
		}
		setNextLessonId(nextId)
		setResult(res)
		setFinished(true)
	}

	async function onPairsComplete(result: {
		correct: boolean
		wrongWordIds: number[]
	}) {
		setMascot(result.correct ? 'correct' : 'wrong')
		if (result.correct) setCorrectCount(c => c + 1)
		setChecked(true)
		setIsCorrect(result.correct)
		// Отправляем результат по каждой паре — сила слова обновляется и при ошибке
		const pairs = current?.type === 'match_pairs' ? current.pairs : []
		const deviceId = getDeviceId()
		await Promise.all(
			pairs.map(p =>
				apiPost(`/api/lesson/${lessonId}/answer`, {
					deviceId,
					wordId: p.wordId,
					correct: !result.wrongWordIds.includes(p.wordId)
				}).catch(() => {})
			)
		)
	}

	if (error) {
		return (
			<main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
				<p className="text-muted">Урок не найден.</p>
				<button
					onClick={() => router.push('/learn')}
					className="rounded-2xl bg-emerald-deep px-6 py-3 font-semibold text-white"
				>
					К карте уроков
				</button>
			</main>
		)
	}

	if (!lesson || exercises.length === 0) {
		return (
			<main className="flex min-h-dvh items-center justify-center">
				<p className="text-muted">Загрузка урока…</p>
			</main>
		)
	}

	if (finished && result) {
		return (
			<main className="relative flex min-h-dvh flex-col items-center justify-center px-6 text-center">
				<div className="pattern pointer-events-none absolute inset-0" />
				<div className="relative z-10 flex flex-col items-center gap-5">
					<div className="flex h-32 w-32 items-center justify-center rounded-full bg-success/15 text-7xl">
						🏆
					</div>
					<h2 className="text-2xl font-bold text-emerald-deep">
						Урок пройден!
					</h2>
					<div className="flex gap-4">
						<div className="rounded-2xl bg-card px-5 py-3 shadow-sm">
							<div className="text-2xl font-bold">+{result.xpGain}</div>
							<div className="text-xs text-muted">XP</div>
						</div>
						<div className="rounded-2xl bg-card px-5 py-3 shadow-sm">
							<div className="text-2xl font-bold">+{result.gemGain}</div>
							<div className="text-xs text-muted">гемы</div>
						</div>
						<div className="rounded-2xl bg-card px-5 py-3 shadow-sm">
							<div className="text-2xl font-bold">🔥{result.streak}</div>
							<div className="text-xs text-muted">стрик</div>
						</div>
					</div>
					<p className="text-muted">
						Верно {correctCount} из {exercises.length}
					</p>
					<div className="flex w-full flex-col gap-2 pt-1">
						{nextLessonId && (
							<button
								onClick={() => router.push(`/lesson/${nextLessonId}`)}
								className="tap btn-primary w-full rounded-2xl bg-emerald-deep px-6 py-3.5 font-semibold text-white"
							>
								Следующий урок
							</button>
						)}
						<button
							onClick={() => {
								setIdx(0)
								setSelected(null)
								setBuiltBlocks([])
								setChecked(false)
								setIsCorrect(false)
								setCorrectCount(0)
								setMascot('idle')
								setResult(null)
								setFinished(false)
								setShowCards(cards.length > 0)
							}}
							className="tap w-full rounded-2xl border-2 border-emerald-deep/30 px-6 py-3.5 font-semibold text-emerald-deep"
						>
							Повторить урок
						</button>
						<Link
							href="/learn"
							className="tap text-center text-sm font-medium text-emerald-deep underline underline-offset-4"
						>
							К карте уроков
						</Link>
					</div>
				</div>
			</main>
		)
	}

	const canCheck =
		current.type === 'match_pairs'
			? false
			: current.type === 'build_sentence'
				? builtBlocks.length === current.blocks.length
				: !!selected

	return (
		<main className="relative flex min-h-dvh flex-col px-5 py-6">
			<div className="pattern pointer-events-none absolute inset-0" />
			<div className="relative z-10 flex min-h-0 flex-1 flex-col">
				{/* Прогресс + выход из урока */}
				<div className="mb-4 flex items-center gap-3">
					<button
						onClick={() => setExitConfirm(true)}
						aria-label="Выйти из урока"
						title="Выйти из урока"
						className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card text-ink shadow-sm"
					>
						<svg
							viewBox="0 0 24 24"
							className="h-7 w-7"
							fill="none"
							stroke="currentColor"
							strokeWidth={3.5}
							strokeLinecap="round"
							aria-hidden="true"
						>
							<path d="M6 6l12 12M18 6L6 18" />
						</svg>
					</button>
					<div className="flex flex-1 items-center gap-3">
						<div className="h-3 flex-1 overflow-hidden rounded-full bg-black/10">
							<div
								className="h-full bg-emerald-deep transition-all"
								style={{ width: `${progress}%` }}
							/>
						</div>
						<span className="shrink-0 text-xs font-semibold text-muted">
							Верно {correctCount}/{exercises.length}
						</span>
					</div>
				</div>

				<div
					key={idx}
					className="flex-1 animate-slide-up"
				>
					{current.type === 'translate' && (
						<TranslateExercise
							promptAr={current.promptAr}
							options={current.options}
							answer={current.answer}
							selected={selected}
							onSelect={setSelected}
							checked={checked}
						/>
					)}
					{current.type === 'fill_gap' && (
						<FillGapExercise
							arWithGap={current.arWithGap}
							ru={current.ru}
							options={current.options}
							answer={current.answer}
							selected={selected}
							onSelect={setSelected}
							checked={checked}
						/>
					)}
					{current.type === 'choose_spelling' && (
						<ChooseSpellingExercise
							promptRu={current.promptRu}
							options={current.options}
							answer={current.answer}
							selected={selected}
							onSelect={setSelected}
							checked={checked}
						/>
					)}
					{current.type === 'build_sentence' && (
						<BuildSentenceExercise
							ru={current.ru}
							blocks={current.blocks}
							answer={current.answer}
							checked={checked}
							onAnswerChange={setBuiltBlocks}
						/>
					)}
					{current.type === 'match_pairs' && (
						<MatchPairsExercise
							pairs={current.pairs}
							onComplete={onPairsComplete}
						/>
					)}
				</div>

				{/* Вспомогательные кнопки: слова урока, навигация */}
				<div className="mt-4 flex flex-wrap items-center gap-2">
					<button
						onClick={() => setShowCards(true)}
						className="tap rounded-full border-2 border-black/10 bg-card px-4 py-2 text-sm font-medium text-emerald-deep"
					>
						Слова урока
					</button>
					<button
						onClick={() => {
							setIdx(i => Math.max(0, i - 1))
							setChecked(false)
							setSelected(null)
							setBuiltBlocks([])
							setIsCorrect(false)
							setMascot('idle')
						}}
						disabled={idx === 0}
						className="tap rounded-full border-2 border-black/10 bg-card px-4 py-2 text-sm font-medium text-muted disabled:opacity-40"
					>
						Назад
					</button>
				</div>

				{/* Баннер результата */}
				{checked && (
					<div
						aria-live="polite"
						className={[
							'mt-4 rounded-2xl px-4 py-3 text-sm font-medium animate-pop',
							isCorrect
								? 'bg-success/15 text-success'
								: 'bg-error/15 text-error'
						].join(' ')}
					>
						{isCorrect ? (
							'Верно!'
						) : (
							<>
								Неверно. Правильно:{' '}
								<span
									className="ar font-semibold"
									dir="rtl"
								>
									{correctAnswerForBanner}
								</span>
							</>
						)}
					</div>
				)}

				<div className="pt-4">
					{current.type === 'match_pairs' ? (
						<button
							disabled={!checked}
							onClick={next}
							className="tap w-full rounded-2xl bg-brass px-6 py-4 text-lg font-semibold text-white disabled:opacity-40"
						>
							Дальше
						</button>
					) : !checked ? (
						<button
							disabled={!canCheck}
							onClick={check}
							className="tap btn-primary w-full rounded-2xl bg-emerald-deep px-6 py-4 text-lg font-semibold text-white disabled:opacity-40"
						>
							Проверить
						</button>
					) : (
						<button
							onClick={next}
							className="tap w-full rounded-2xl bg-brass px-6 py-4 text-lg font-semibold text-white"
						>
							Дальше
						</button>
					)}
				</div>

				{showCards && (
					<div className="fixed inset-0 z-30 flex min-h-dvh flex-col bg-sand px-5 py-6">
						<div className="pattern pointer-events-none absolute inset-0" />
						<div className="relative z-10 flex min-h-0 flex-1 flex-col">
							<div className="mb-3 flex items-center gap-3">
								<button
									onClick={() => setExitConfirm(true)}
									aria-label="Выйти из урока"
									title="Выйти из урока"
									className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card text-ink shadow-sm"
								>
									<svg
										viewBox="0 0 24 24"
										className="h-7 w-7"
										fill="none"
										stroke="currentColor"
										strokeWidth={3.5}
										strokeLinecap="round"
										aria-hidden="true"
									>
										<path d="M6 6l12 12M18 6L6 18" />
									</svg>
								</button>
								<p className="flex-1 text-center text-sm font-semibold text-emerald-deep">
									{cardsIntroDone ? 'Слова урока' : 'Знакомимся со словами'}
								</p>
								{cardsIntroDone ? (
									<button
										onClick={() => setShowCards(false)}
										className="tap shrink-0 rounded-full border-2 border-black/10 bg-card px-4 py-2 text-sm font-semibold text-emerald-deep"
									>
										Вернуться к уроку
									</button>
								) : (
									<div className="h-11 w-[88px] shrink-0" />
								)}
							</div>
							<Flashcards
								cards={cards}
								onDone={() => {
									setCardsIntroDone(true)
									setShowCards(false)
								}}
							/>
						</div>
					</div>
				)}

				{/* Подтверждение выхода из урока */}
				{exitConfirm && (
					<div
						className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-5"
						role="dialog"
						aria-modal="true"
						aria-label="Выйти из урока?"
						onClick={() => setExitConfirm(false)}
					>
						<div
							className="animate-pop w-full max-w-[340px] rounded-3xl bg-card p-6 text-center shadow-xl"
							onClick={e => e.stopPropagation()}
						>
							<h2 className="text-xl font-bold text-ink">
								Точно хочешь выйти?
							</h2>
							<p className="mt-2 text-sm text-muted">
								Прогресс этого урока не сохранится.
							</p>
							<div className="mt-5 flex flex-col gap-2">
								<button
									onClick={() => router.push('/learn')}
									className="tap w-full rounded-2xl bg-error px-6 py-3.5 font-semibold text-white"
								>
									Да, выйти
								</button>
								<button
									onClick={() => setExitConfirm(false)}
									className="tap w-full rounded-2xl border-2 border-emerald-deep/30 px-6 py-3.5 font-semibold text-emerald-deep"
								>
									Остаться
								</button>
							</div>
						</div>
					</div>
				)}
			</div>
		</main>
	)
}
