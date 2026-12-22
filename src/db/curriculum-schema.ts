import { sql } from 'drizzle-orm'
import type { db } from './index'

type Database = typeof db
const ready = new WeakMap<Database, Promise<void>>()

// Аддитивная миграция старой схемы без удаления данных.
async function addColumn(database: Database, table: string, column: string) {
	const exists = async () => (await database.all<{ name: string }>(sql`PRAGMA table_info(${sql.identifier(table)})`))
		.some(info => info.name === column)
	if (await exists()) return
	try {
		await database.run(sql`ALTER TABLE ${sql.identifier(table)} ADD COLUMN ${sql.identifier(column)} INTEGER`)
	} catch (error) {
		// При одновременном запуске другой запрос мог уже добавить колонку.
		if (!(await exists())) throw error
	}
}

export function ensureCurriculumSchema(database: Database): Promise<void> {
	let pending = ready.get(database)
	if (!pending) {
		pending = (async () => {
			await addColumn(database, 'words', 'introduced_at')
			await addColumn(database, 'lesson_items', 'order_in_lesson')
		})().catch(error => {
			ready.delete(database)
			throw error
		})
		ready.set(database, pending)
	}
	return pending
}
