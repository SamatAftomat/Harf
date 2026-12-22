import type { AnswerExercise, AnswerFeedback, ExerciseFeedback, FeedbackMap, PairDefinition, PairFeedback } from '@/lib/exercise-types'

export class AttemptError extends Error {
	constructor(message: string, public readonly status = 400) {
		super(message)
	}
}

// Одинаковая проверка на устройстве для отклика и на сервере для результата.
export function checkAnswer(exercise: AnswerExercise, response: unknown): AnswerFeedback {
	let submitted: string | string[]
	if (exercise.type === 'build_sentence') {
		if (!Array.isArray(response) || response.length !== exercise.blocks.length || response.some(value => typeof value !== 'string')) {
			throw new AttemptError('invalid sentence blocks')
		}
		const remaining = [...exercise.blocks]
		for (const block of response) {
			const index = remaining.indexOf(block)
			if (index === -1) throw new AttemptError('invalid sentence blocks')
			remaining.splice(index, 1)
		}
		submitted = response
	} else {
		if (typeof response !== 'string' || !exercise.options.includes(response)) throw new AttemptError('invalid option')
		submitted = response
	}
	const value = Array.isArray(submitted) ? submitted.join(' ') : submitted
	return { type: 'answer', complete: true, correct: value === exercise.answer, correctAnswer: exercise.answer, submitted }
}

export function checkPair(
	exercise: { pairs: PairDefinition[] },
	previous: ExerciseFeedback | undefined,
	response: unknown
): PairFeedback {
	const state: PairFeedback = previous?.type === 'pairs' ? previous : {
		type: 'pairs', complete: false, correct: false, matched: [], wrongLeftIds: []
	}
	if (state.complete) return state
	if (typeof response !== 'object' || response === null) throw new AttemptError('invalid pair')
	const { leftId, rightId } = response as { leftId?: unknown; rightId?: unknown }
	const left = exercise.pairs.find(pair => pair.leftId === leftId)
	const right = exercise.pairs.find(pair => pair.rightId === rightId)
	if (!left || !right) throw new AttemptError('invalid pair')

	if (state.matched.some(move => move.leftId === left.leftId && move.rightId === right.rightId)) return state
	if (state.matched.some(move => move.leftId === left.leftId || move.rightId === right.rightId)) {
		throw new AttemptError('pair already matched', 409)
	}
	if (left.rightId !== right.rightId) {
		// Повторная ошибка по этому слову уже учтена.
		if (state.wrongLeftIds.includes(left.leftId)) return state
		return { ...state, wrongLeftIds: [...state.wrongLeftIds, left.leftId] }
	}

	const matched = [...state.matched, { leftId: left.leftId, rightId: right.rightId }]
	const complete = matched.length === exercise.pairs.length
	return {
		...state, matched, complete,
		correct: complete && state.wrongLeftIds.length === 0,
		correctAnswer: complete ? exercise.pairs.map(pair => `${pair.ar} — ${pair.ru}`).join(' • ') : undefined
	}
}

// Для отдельного урока на пары считаем каждое слово, а не целый раунд.
export function summarizeFeedback(
	exercises: { id: string; type: string; pairs?: PairDefinition[] }[],
	feedback: FeedbackMap,
	countPairs = false
) {
	let total = 0
	let correctCount = 0
	let completedExercises = 0
	let answered = 0
	for (const exercise of exercises) {
		const result = feedback[exercise.id]
		if (result?.complete) completedExercises++
		if (countPairs && exercise.type === 'match_pairs' && exercise.pairs) {
			total += exercise.pairs.length
			if (result?.type === 'pairs') {
				answered += result.matched.length
				correctCount += result.matched.filter(move => !result.wrongLeftIds.includes(move.leftId)).length
			}
		} else {
			total++
			if (result?.complete) {
				answered++
				if (result.correct) correctCount++
			}
		}
	}
	return { total, correctCount, completedExercises, answered }
}
