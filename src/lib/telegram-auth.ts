import { createHmac, timingSafeEqual } from 'node:crypto'

export function telegramUser(req: Request) {
	const token = process.env.BOT_TOKEN?.replace(/\s+/g, '')
	const raw = req.headers.get('x-telegram-init-data')
	if (!token || !raw || raw.length > 12000) return null
	const data = new URLSearchParams(raw)
	const hash = data.get('hash')
	if (!hash || !/^[a-f0-9]{64}$/i.test(hash) || new Set(data.keys()).size !== data.size) return null
	data.delete('hash')
	data.sort()
	const check = Array.from(data, ([key, value]) => `${key}=${value}`).join('\n')
	const secret = createHmac('sha256', 'WebAppData').update(token).digest()
	const expected = createHmac('sha256', secret).update(check).digest()
	if (!timingSafeEqual(expected, Buffer.from(hash, 'hex'))) return null

	const age = Date.now() / 1000 - Number(data.get('auth_date'))
	if (!Number.isFinite(age) || age < -60 || age > 86400) return null
	try {
		const user = JSON.parse(data.get('user') ?? 'null')
		if (!Number.isSafeInteger(user?.id) || user.id <= 0 || typeof user.first_name !== 'string') return null
		return { key: `tg:${user.id}`, name: user.first_name.trim().slice(0, 64) || 'Ученик' }
	} catch {
		return null
	}
}

export function unauthorized() {
	return Response.json({ error: 'Открой Harf заново через Telegram' }, { status: 401 })
}
