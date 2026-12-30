import { db } from '@/db'
import { learningAttempts, userProgress, userStats } from '@/db/schema'
import { telegramUser, unauthorized } from '@/lib/telegram-auth'
import { ensureAttemptStorage } from '@/lib/learning-attempts'
import { eq, sql } from 'drizzle-orm'

export async function POST(req: Request) {
	const user = telegramUser(req)
	if (!user) return unauthorized()
	const body = await req.json().catch(() => null)
	const legacy = body?.legacyId
	const session = { key: user.key, name: user.name }
	await db.run(sql`CREATE TABLE IF NOT EXISTS harf_profiles (account TEXT PRIMARY KEY, nickname TEXT NOT NULL)`)
	// Принимаем только случайный идентификатор старого клиента, никогда ключ Telegram.
	if (typeof legacy !== 'string' || !/^(?:[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}|dev-\d{13}-0\.\d{12,20})$/i.test(legacy)) {
		return Response.json(session)
	}
	await ensureAttemptStorage()
	const result = await db.transaction(async tx => {
		const [old] = await tx.select().from(userStats).where(eq(userStats.deviceId, legacy)).limit(1)
		if (!old || (!old.xp && !JSON.parse(old.completedLessons).length)) return session
		const [existing] = await tx.select().from(userStats).where(eq(userStats.deviceId, user.key)).limit(1)
		if (existing && (existing.xp || JSON.parse(existing.completedLessons).length)) return session
		if (body.confirm !== true) return { ...session, importCount: JSON.parse(old.completedLessons).length }
		if (existing) {
			// Пустой профиль мог появиться при первом входе с другого телефона.
			await tx.update(userStats).set({ deviceId: `empty:${existing.id}` }).where(eq(userStats.id, existing.id))
		}
		await tx.update(userStats).set({ deviceId: user.key }).where(eq(userStats.deviceId, legacy))
		await tx.update(userProgress).set({ deviceId: user.key }).where(eq(userProgress.deviceId, legacy))
		await tx.update(learningAttempts).set({ deviceId: user.key }).where(eq(learningAttempts.deviceId, legacy))
		return session
	})
	return Response.json(result)
}
