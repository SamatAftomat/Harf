export type LessonType = 'new' | 'review' | 'pairs' | 'master'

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

export type PairDefinition = { leftId: string; rightId: string; ar: string; ru: string }
export type AnswerExercise = (ChoiceExercise | SentenceExercise) & { answer: string }
// Для учебных упражнений доступны решения для мгновенного отклика.
export type PracticeExercise = AnswerExercise | (PairExercise & { pairs: PairDefinition[] })

export type AnswerFeedback = {
	type: 'answer'
	complete: true
	correct: boolean
	correctAnswer: string
	submitted: string | string[]
}

export type PairMove = { leftId: string; rightId: string }
export type ExerciseResponse = string | string[] | PairMove
export type SubmittedResponse = { exerciseId: string; response: ExerciseResponse }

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
	nextLessonId?: number | null
}
