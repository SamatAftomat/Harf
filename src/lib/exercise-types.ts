export type ChoiceExercise =
	| { id: string; type: 'translate'; wordId: number; promptAr: string; options: string[] }
	| { id: string; type: 'choose_spelling'; wordId: number; promptRu: string; options: string[] }
	| { id: string; type: 'fill_gap'; wordId: number; sentenceId: number; arWithGap: string; ru: string; options: string[] }

export type SentenceExercise = {
	id: string
	type: 'build_sentence'
	wordId: number
	sentenceId: number
	ru: string
	blocks: string[]
}

export type PairExercise = {
	id: string
	type: 'match_pairs'
	left: { id: string; ar: string }[]
	right: { id: string; ru: string }[]
}

export type Exercise = ChoiceExercise | SentenceExercise | PairExercise

export type AnswerFeedback = {
	type: 'answer'
	complete: true
	correct: boolean
	correctAnswer: string
	submitted: string | string[]
}

export type PairMove = { leftId: string; rightId: string }

export type PairFeedback = {
	type: 'pairs'
	complete: boolean
	correct: boolean
	matched: PairMove[]
	wrongLeftIds: string[]
	correctAnswer?: string
}

export type ExerciseFeedback = AnswerFeedback | PairFeedback
export type FeedbackMap = Record<string, ExerciseFeedback>

export type LessonResult = {
	xpGain: number
	gemGain: number
	streak: number
	correctCount: number
	total: number
	xp: number
	gems: number
	completedLessons: number[]
}
