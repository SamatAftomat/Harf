'use client'

import { useEffect, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { telegramHeaders, apiPost } from '@/lib/client'
import Pronunciation from '@/components/Pronunciation'
import { passages } from '@/lib/readings'
import Flashcards from '@/components/Flashcards'
import TranslateExercise from '@/components/exercises/TranslateExercise'
import FillGapExercise from '@/components/exercises/FillGapExercise'
import MatchPairsExercise from '@/components/exercises/MatchPairsExercise'
import ChooseSpellingExercise from '@/components/exercises/ChooseSpellingExercise'
import BuildSentenceExercise from '@/components/exercises/BuildSentenceExercise'
import { checkAnswer, checkPair, summarizeFeedback } from '@/lib/exercise-feedback'
import type { PracticeExercise, ExerciseResponse, FeedbackMap, LessonResult, LessonType, PairMove, SubmittedResponse } from '@/lib/exercise-types'


type Lesson = { topic: string; id: number; title: string; orderNum: number; type: LessonType }
type Card = { wordId: number; ar: string; arPlain: string; ru: string; tr?: string }

export default function LessonPage() {
	const params = useParams<{ id: string }>()
	const lessonId = Number(params.id)
	const [run, setRun] = useState(0)

	return <LessonRun key={`${lessonId}-${run}`} lessonId={lessonId} onRepeat={() => setRun(value => value + 1)} />
}

function LessonRun({ lessonId, onRepeat }: { lessonId: number; onRepeat: () => void }) {
	const router = useRouter()
	const [lesson, setLesson] = useState<Lesson | null>(null)
	const [attemptId, setAttemptId] = useState('')
	const [exercises, setExercises] = useState<PracticeExercise[]>([])
	const [cards, setCards] = useState<Card[]>([])
	const [showCards, setShowCards] = useState(false)
	const [cardsIntroDone, setCardsIntroDone] = useState(false)
	const [idx, setIdx] = useState(0)
	const [draft, setDraft] = useState<string | null>(null)
	const [builtBlocks, setBuiltBlocks] = useState<string[]>([])
	const [feedback, setFeedback] = useState<FeedbackMap>({})
	const feedbackRef = useRef<FeedbackMap>({})
	const responses = useRef<SubmittedResponse[]>([])
	const [result, setResult] = useState<LessonResult | null>(null)
	const [finishScreen, setFinishScreen] = useState(false)
	const [error, setError] = useState(false)
	const [requestError, setRequestError] = useState('')
	const [busy, setBusy] = useState(false)
	const pending = useRef(false)
	const [exitConfirm, setExitConfirm] = useState(false)

	useEffect(() => {
		const controller = new AbortController()
		fetch(`/api/lesson/${lessonId}`, {
			headers: telegramHeaders(), signal: controller.signal, cache: 'no-store'
		})
			.then(response => {
				if (!response.ok) throw new Error('lesson load failed')
				return response.json()
			})
			.then(data => {
				if (!data.lesson || !data.attemptId || !Array.isArray(data.exercises) || data.exercises.length === 0 ||
					!data.exercises.every((exercise: PracticeExercise) => exercise.type === 'match_pairs'
						? Array.isArray(exercise.pairs) : typeof exercise.answer === 'string'))
					throw new Error('bad data')
				if (controller.signal.aborted) return
				setLesson(data.lesson)
				setAttemptId(data.attemptId)
				setExercises(data.exercises)
				setCards(Array.isArray(data.cards) ? data.cards : [])
				setShowCards(Array.isArray(data.cards) && data.cards.length > 0)
			})
			.catch(() => {
				if (!controller.signal.aborted) setError(true)
			})
		return () => controller.abort()
	}, [lessonId])

	const current = exercises[idx]
	const currentFeedback = current ? feedback[current.id] : undefined
	const checked = currentFeedback?.complete ?? false
	const isCorrect = currentFeedback?.correct ?? false
	const correctAnswerForBanner = currentFeedback?.correctAnswer ?? ''
	const submitted = currentFeedback?.type === 'answer' ? currentFeedback.submitted : undefined
	const selected = typeof submitted === 'string' ? submitted : draft
	const score = summarizeFeedback(exercises, feedback, lesson?.type === 'pairs')
	const correctCount = score.correctCount
	const answeredCount = score.completedExercises
	const progress = score.total > 0 ? score.answered / score.total * 100 : 0

	function submitResponse(response: ExerciseResponse) {
		if (!current || pending.current || !attemptId) return
		const previous = feedbackRef.current[current.id]
		if (previous?.complete) return previous
		setRequestError('')
		try {
			const answer = current.type === 'match_pairs'
				? checkPair(current, previous, response)
				: checkAnswer(current, response)
			// Запоминаем только действия, меняющие оценку задания.
			if (answer !== previous) {
				responses.current.push({ exerciseId: current.id, response })
				const updated = { ...feedbackRef.current, [current.id]: answer }
				feedbackRef.current = updated
				setFeedback(updated)
			}
			return answer
		} catch {
			setRequestError('Не удалось проверить ответ. Попробуй ещё раз.')
		}
	}

	function check() {
		if (!current || current.type === 'match_pairs') return
		if (current.type === 'build_sentence') {
			if (builtBlocks.length === current.blocks.length) submitResponse(builtBlocks)
		} else if (selected !== null) {
			submitResponse(selected)
		}
	}

	function goTo(index: number) {
		setIdx(index)
		setDraft(null)
		setBuiltBlocks([])
		setRequestError('')
	}

	function next() {
		if (pending.current || !checked) return
		if (idx + 1 < exercises.length) {
			goTo(idx + 1)
			return
		}
		void finish()
	}

	async function finish() {
		if (pending.current || answeredCount !== exercises.length) return
		pending.current = true
		setFinishScreen(true)
		setBusy(true)
		setRequestError('')
		try {
			const response = await apiPost<LessonResult>(`/api/lesson/${lessonId}/finish`, {
				attemptId, responses: responses.current
			})
			setResult(response)
		} catch {
			setRequestError('Не удалось сохранить урок. Попробуй ещё раз.')
		} finally {
			pending.current = false
			setBusy(false)
		}
	}

	function onPairMove(move: PairMove) {
		const answer = submitResponse(move)
		return answer?.type === 'pairs' ? answer : undefined
	}

	if (error) {
		return (
			<main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
				<p className="text-muted">Не удалось загрузить урок.</p>
				<button onClick={onRepeat} className="rounded-2xl bg-emerald-deep px-6 py-3 font-semibold text-white">
					Повторить попытку
				</button>
				<button
					onClick={() => router.push('/learn')}
					className="text-sm font-semibold text-emerald-deep underline"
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

	if (finishScreen) {
		return (
			<main className="relative flex min-h-dvh flex-col items-center justify-center px-6 text-center">
				<div className="pattern pointer-events-none absolute inset-0" />
				<div className="relative z-10 flex flex-col items-center gap-5">
					<div className="flex h-32 w-32 items-center justify-center rounded-full bg-success/15 text-7xl">
						🏆
					</div>
					<h2 className="text-2xl font-bold text-emerald-deep">
						{result ? 'Урок пройден!' : 'Урок завершён!'}
					</h2>
					{result && <div className="flex gap-4">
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
					</div>}
					<p className="text-muted">
						Верно {result?.correctCount ?? correctCount} из {result?.total ?? score.total}
					</p>
					{!result && (
						<div className="flex w-full flex-col gap-3" aria-live="polite">
							{busy ? <p className="text-sm text-muted">Сохраняем результат…</p> : (
								<>
									<p role="alert" className="text-sm text-error">{requestError}</p>
									<button onClick={finish} className="tap btn-primary rounded-2xl bg-emerald-deep px-6 py-3.5 font-semibold text-white">
										Повторить сохранение
									</button>
									<Link href="/learn" className="text-sm font-medium text-emerald-deep underline">
										К карте уроков
									</Link>
								</>
							)}
						</div>
					)}
					{result && <div className="flex w-full flex-col gap-2 pt-1">
						{result.nextLessonId && (
							<button
								onClick={() => router.push(`/lesson/${result.nextLessonId}`)}
								className="tap btn-primary w-full rounded-2xl bg-emerald-deep px-6 py-3.5 font-semibold text-white"
							>
								Следующий урок
							</button>
						)}
						<button
							onClick={onRepeat}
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
					</div>}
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
						disabled={busy}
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
							Верно {correctCount}/{score.total}
						</span>
					</div>
				</div>

				{lesson && passages(lesson.topic) && <p className="text-center text-xs text-muted">Предварительный разбор · ожидает проверки преподавателем</p>}
				<fieldset
					key={current.id}
					disabled={busy}
					className="min-w-0 flex-1 animate-slide-up"
				>
					{lesson && !showCards && !passages(lesson.topic) && current.type === 'translate' && <Pronunciation text={current.promptAr} />}
					{lesson && !showCards && !passages(lesson.topic) && currentFeedback?.correct && current.type !== 'match_pairs' && current.type !== 'translate' && (
						<Pronunciation auto text={current.type === 'fill_gap' ? current.arWithGap.replace('___', current.answer) : current.answer} />
					)}
					{current.type === 'translate' && (
						<TranslateExercise
							promptAr={current.promptAr}
							options={current.options}
							answer={correctAnswerForBanner}
							selected={selected}
							onSelect={setDraft}
							checked={checked}
						/>
					)}
					{current.type === 'fill_gap' && (
						<FillGapExercise
							arWithGap={current.arWithGap}
							ru={current.ru}
							options={current.options}
							answer={correctAnswerForBanner}
							selected={selected}
							onSelect={setDraft}
							checked={checked}
						/>
					)}
					{current.type === 'choose_spelling' && (
						<ChooseSpellingExercise
							promptRu={current.promptRu}
							options={current.options}
							answer={correctAnswerForBanner}
							selected={selected}
							onSelect={setDraft}
							checked={checked}
						/>
					)}
					{current.type === 'build_sentence' && (
						<BuildSentenceExercise
							ru={current.ru}
							blocks={current.blocks}
							answer={correctAnswerForBanner}
							initialAnswer={Array.isArray(submitted) ? submitted : undefined}
							checked={checked}
							onAnswerChange={setBuiltBlocks}
						/>
					)}
					{current.type === 'match_pairs' && (
						<MatchPairsExercise
							left={current.left}
							right={current.right}
							feedback={currentFeedback?.type === 'pairs' ? currentFeedback : undefined}
							onMove={onPairMove}
						/>
					)}
				</fieldset>

				{/* Вспомогательные кнопки: слова урока, навигация */}
				<div className="mt-4 flex flex-wrap items-center gap-2">
					<button
						onClick={() => setShowCards(true)}
						disabled={busy || cards.length === 0}
						className="tap rounded-full border-2 border-black/10 bg-card px-4 py-2 text-sm font-medium text-emerald-deep"
					>
						Слова урока
					</button>
					<button
						onClick={() => goTo(idx - 1)}
						disabled={idx === 0 || busy}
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

				{requestError && <p role="alert" className="mt-3 text-sm text-error">{requestError}</p>}
				<div className="pt-4">
					{current.type === 'match_pairs' ? (
						<button
							disabled={!checked || busy}
							onClick={next}
							className="tap w-full rounded-2xl bg-brass px-6 py-4 text-lg font-semibold text-white disabled:opacity-40"
						>
							Дальше
						</button>
					) : !checked ? (
						<button
							disabled={!canCheck || busy}
							onClick={check}
							className="tap btn-primary w-full rounded-2xl bg-emerald-deep px-6 py-4 text-lg font-semibold text-white disabled:opacity-40"
						>
							Проверить
						</button>
					) : (
						<button
							onClick={next}
							disabled={busy}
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
								topic={lesson?.topic ?? ''}
								order={lesson?.orderNum ?? 1}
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
