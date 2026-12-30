'use client'

import Script from 'next/script'
import { useState, type ReactNode } from 'react'
import { apiPost, getLegacyId, setAccount } from '@/lib/client'

type Login = { name: string; key: string; importCount?: number }

export default function TelegramGate({ children }: { children: ReactNode }) {
	const [ready, setReady] = useState(false)
	const [message, setMessage] = useState('Открываем Harf…')
	const [pending, setPending] = useState<Login | null>(null)

	async function login(legacyId: string | null, confirm = false, skip = false) {
		setPending(null)
		setMessage('Открываем Harf…')
		try {
			const user = await apiPost<Login>('/api/auth', { legacyId, confirm })
			const skipKey = `harf_skip_import:${user.key}`
			if (skip) localStorage.setItem(skipKey, '1')
			if (user.importCount !== undefined && !localStorage.getItem(skipKey)) {
				setPending(user)
				return
			}
			setAccount(user.key)
			setReady(true)
		} catch (error) {
			setMessage((error as {data?: {error?: string}}).data?.error ?? 'Не удалось войти. Проверь подключение.')
		}
	}

	if (ready) return children
	return (
		<main className="grid min-h-dvh place-content-center gap-5 p-7 text-center text-emerald-dark">
			<Script src="https://telegram.org/js/telegram-web-app.js" onReady={() => { void login(getLegacyId()) }} onError={() => setMessage('Не удалось подключиться к Telegram.')} />
			<h1 className="text-4xl font-extrabold">Harf</h1>
			{pending ? <>
				<p>На устройстве пройдено уроков — {pending.importCount}. Перенести прогресс в Telegram-профиль «{pending.name}»?</p>
				<button className="rounded-2xl bg-emerald-deep p-4 text-white" onClick={() => login(getLegacyId(), true)}>Перенести прогресс</button>
				<button onClick={() => login(null, false, true)}>Это чужой прогресс</button>
			</> : <>
				<p>{message}</p>
				{message !== 'Открываем Harf…' && <button onClick={() => location.reload()}>Повторить</button>}
			</>}
		</main>
	)
}
