'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import audio from '../../content/audio.json'

const recordings: Record<string, string> = audio
const cache = new Map<string, HTMLAudioElement>()
let active: HTMLAudioElement | SpeechSynthesisUtterance | null = null

function recording(text: string) {
	const url = recordings[text.normalize('NFC')]
	if (!url) return
	let clip = cache.get(url)
	if (!clip) {
		clip = new Audio(url)
		cache.set(url, clip)
		if (cache.size > 12) cache.delete(cache.keys().next().value!)
	}
	return clip
}

function stop() {
	if (active instanceof HTMLAudioElement) active.pause()
	else if (active) window.speechSynthesis.cancel()
	active = null
}

function hamed() {
	return window.speechSynthesis?.getVoices().find(voice =>
		/^ar[-_]SA/i.test(voice.lang) && /hamed/i.test(voice.name))
}

function subscribe(callback: () => void) {
	const synth = window.speechSynthesis
	synth?.addEventListener?.('voiceschanged', callback)
	return () => synth?.removeEventListener?.('voiceschanged', callback)
}

function hasVoice() {
	return Boolean(hamed())
}

// Готовые записи работают и в WebView без системного синтеза речи.
const recorded = () => true
const noSubscription = () => () => {}

type Props = { text: string; auto?: boolean; compact?: boolean; upcoming?: string[] }

export default function Pronunciation({ text, auto, compact, upcoming }: Props) {
	const hasClip = Boolean(recordings[text.normalize('NFC')])
	const available = useSyncExternalStore(
		hasClip ? noSubscription : subscribe,
		hasClip ? recorded : hasVoice,
		() => hasClip
	)
	const owned = useRef<HTMLAudioElement | SpeechSynthesisUtterance | null>(null)
	const [notice, setNotice] = useState('')
	const [muted, setMuted] = useState(false)

	useEffect(() => {
		upcoming?.slice(0, 2).forEach(recording)
	}, [upcoming])

	useEffect(() => {
		setNotice('')
		if (!available) return
		const disabled = localStorage.getItem('harf_mute') === '1'
		setMuted(disabled)
		if (auto && !disabled) owned.current = play(text, 1, () => setNotice('Нажми 🔊 для воспроизведения.'))
		return () => {
			if (active === owned.current) stop()
		}
	}, [text, auto, available])

	function listen(speed: number) {
		if (!hasClip && !hamed()) {
			setNotice(!window.speechSynthesis
				? 'В этом окне Telegram недоступен синтез речи.'
				: 'Устройство не предоставляет голос Хамеда для арабского языка.')
			return
		}
		setNotice('')
		owned.current = play(text, speed, () => setNotice('Не удалось воспроизвести звук.'))
	}

	return (
		<div className="flex flex-wrap items-center justify-center gap-2 text-sm text-emerald-deep">
			<button type="button" className="rounded-full bg-emerald-50 px-3 py-2" aria-label={available ? 'Прослушать' : 'Проверить озвучку'} onClick={() => listen(1)}>
				{available ? '🔊' : '🔇'} {!compact && (available ? 'Слушать' : 'Проверить озвучку')}
			</button>
			{available && !compact && <button type="button" className="rounded-full bg-emerald-50 px-3 py-2" aria-label="Прослушать медленно" onClick={() => listen(0.75)}>0,75×</button>}
			{available && auto && <button type="button" aria-pressed={!muted} onClick={() => {
				localStorage.setItem('harf_mute', muted ? '0' : '1')
				setMuted(!muted)
				if (!muted) stop()
				else listen(1)
			}}>Авто {muted ? 'выкл.' : 'вкл.'}</button>}
			{notice && <span role="status" className="basis-full text-center text-xs">{notice}</span>}
		</div>
	)
}

function play(text: string, rate: number, failed: () => void) {
	stop()
	const clip = recording(text)
	if (clip) {
		active = clip
		clip.currentTime = 0
		clip.playbackRate = rate
		void clip.play().catch(error => {
			if (active === clip && error.name !== 'AbortError') failed()
		})
	} else {
		const voice = hamed()
		if (!voice) {
			failed()
			return null
		}
		const speech = new SpeechSynthesisUtterance(text)
		active = speech
		speech.voice = voice
		speech.lang = voice.lang
		speech.rate = rate * 0.88
		speech.onerror = () => { if (active === speech) failed() }
		window.speechSynthesis.speak(speech)
	}
	return active
}
