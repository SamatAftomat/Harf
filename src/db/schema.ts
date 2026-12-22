import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core'

// Схема совместима с Postgres: text -> text, integer -> integer, json-поля
// хранятся как text с JSON-строкой (в Postgres заменяются на jsonb без правки кода-логики).

export const words = sqliteTable('words', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	ar: text('ar').notNull(),
	arPlain: text('ar_plain').notNull(),
	ru: text('ru').notNull(),
	// Транскрипция русскими буквами (показывается только в первых уроках)
	tr: text('tr'),
	level: text('level').notNull(),
	topic: text('topic').notNull(),
	pos: text('pos').notNull(),
	source: text('source').notNull(),
	// Номер урока, в котором слово впервые изучается.
	introducedAt: integer('introduced_at')
})

export const sentences = sqliteTable('sentences', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	level: text('level').notNull(),
	topic: text('topic').notNull(),
	arWithGap: text('ar_with_gap').notNull(),
	ru: text('ru').notNull(),
	// Транскрипция предложения русскими буквами (для первых уроков)
	tr: text('tr'),
	answer: text('answer').notNull(),
	blocks: text('blocks').notNull() // JSON-массив слов
})

export const lessons = sqliteTable('lessons', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	level: text('level').notNull(),
	orderNum: integer('order_num').notNull(),
	type: text('type').notNull(), // 'new' | 'review' | 'pairs' | 'master'
	title: text('title').notNull(),
	topic: text('topic').notNull()
})

export const lessonItems = sqliteTable('lesson_items', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	lessonId: integer('lesson_id').notNull(),
	wordId: integer('word_id'),
	sentenceId: integer('sentence_id'),
	exerciseType: text('exercise_type').notNull(),
	// Строки одного раунда пар имеют общий номер упражнения.
	orderInLesson: integer('order_in_lesson')
})

export const userProgress = sqliteTable('user_progress', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	deviceId: text('device_id').notNull(),
	wordId: integer('word_id').notNull(),
	strength: integer('strength').notNull().default(0),
	lastSeenAt: text('last_seen_at'),
	nextReviewAt: text('next_review_at'),
	// Повторение по кривой забывания: интервалы считаются в номерах уроков
	reviewStage: integer('review_stage').notNull().default(0),
	lastSeenLessonOrder: integer('last_seen_lesson_order'),
	dueLessonOrder: integer('due_lesson_order'),
	lapses: integer('lapses').notNull().default(0)
})

export const userStats = sqliteTable('user_stats', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	deviceId: text('device_id').notNull(),
	streak: integer('streak').notNull().default(0),
	lastActivityDate: text('last_activity_date'),
	xp: integer('xp').notNull().default(0),
	gems: integer('gems').notNull().default(0),
	freezeCount: integer('freeze_count').notNull().default(0),
	startLesson: integer('start_lesson').notNull().default(1),
	completedLessons: text('completed_lessons').notNull().default('[]') // JSON-массив id
})

export const learningAttempts = sqliteTable('learning_attempts', {
	id: text('id').primaryKey(),
	deviceId: text('device_id').notNull(),
	// Отсутствие урока означает вступительный тест.
	lessonId: integer('lesson_id'),
	lessonOrder: integer('lesson_order'),
	exercises: text('exercises').notNull(),
	feedback: text('feedback').notNull().default('{}'),
	result: text('result')
})
