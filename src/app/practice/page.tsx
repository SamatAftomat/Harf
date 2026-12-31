'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Pronunciation, { VoiceNote } from '@/components/Pronunciation'
import BottomNav from '@/components/BottomNav'
import TranslateExercise from '@/components/exercises/TranslateExercise'
import { apiPost, getDeviceId } from '@/lib/client'

type Word = {
	id: number
	ar: string
	ru: string
	topic: string
	reading: boolean
	mistake: boolean
	seen: string | null
}

type Question = { word: Word; options: string[] }

function shuffle<T>(values: T[]) {
	const items = [...values]
	for (let i = items.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1))
		;[items[i], items[j]] = [items[j], items[i]]
	}
	return items
}

function normalize(value: string) {
	return value.toLowerCase().replace(/[\u064B-\u065F\u0670ـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ё/g, 'е').trim()
}

function storageKey(word: Word) {
	return `harf_practice:${getDeviceId()}:${word.id}`
}

export default function Practice() {
	const [words, setWords] = useState<Word[]>([])
	const [status, setStatus] = useState('Загружаем словарь…')
	const [topic, setTopic] = useState('')
	const [query, setQuery] = useState('')
	const [round, setRound] = useState<Question[]>([])
	const [index, setIndex] = useState(0)
	const [answer, setAnswer] = useState<string | null>(null)
	const [score, setScore] = useState(0)

	useEffect(() => {
		let active = true
		apiPost<Word[]>('/api/practice', {}).then(data => {
			if (!active) return
			setWords(data.map(word => {
				const saved = localStorage.getItem(storageKey(word))
				if (saved === `${word.seen}:ok`) return { ...word, mistake: false }
				if (saved === `${word.seen}:retry`) return { ...word, mistake: true }
				return word
			}))
			setStatus('')
		}).catch(() => setStatus('Не удалось загрузить словарь'))
		return () => { active = false }
	}, [])

	const pool = words.filter(word => !topic || word.topic === topic)
	const mistakes = pool.filter(word => word.mistake)
	const term = normalize(query)
	const visible = pool.filter(word => normalize(word.ar).includes(term) || normalize(word.ru).includes(term))
	const current = round[index]

	function start(targets: Word[]) {
		const questions = shuffle(targets).slice(0, 10).map(word => {
			const choices = new Set([...shuffle(pool), ...shuffle(words)].map(item => item.ru))
			choices.delete(word.ru)
			return { word, options: shuffle([word.ru, ...Array.from(choices).slice(0, 3)]) }
		})
		setRound(questions)
		setAnswer(null)
		setScore(0)
		setIndex(0)
		window.scrollTo(0, 0)
	}

	function select(value: string) {
		if (answer !== null) return
		const word = current.word
		const correct = value === word.ru
		setAnswer(value)
		if (correct) setScore(score + 1)
		setWords(items => items.map(item => item.id === word.id ? { ...item, mistake: !correct } : item))
		localStorage.setItem(storageKey(word), `${word.seen}:${correct ? 'ok' : 'retry'}`)
	}

	if (round.length) return (
		<main className="p-5">
			<header className="mb-6 flex justify-between text-sm font-bold text-emerald-deep">
				<button onClick={() => setRound([])}>← К практике</button>
				<span>{Math.min(index + 1, round.length)} / {round.length}</span>
			</header>
			{current ? (
				<>
					{current.word.reading && <p className="mb-2 text-xs text-muted">Предварительный разбор · ожидает проверки преподавателем</p>}
					{!current.word.reading && <Pronunciation text={current.word.ar} />}
					<TranslateExercise promptAr={current.word.ar} answer={current.word.ru} options={current.options}
						selected={answer} checked={answer !== null} onSelect={select} />
					<button className="btn-primary mt-6 w-full rounded-2xl bg-emerald-deep py-4 font-bold text-white disabled:opacity-40"
						disabled={answer === null} onClick={() => {
							setAnswer(null)
							setIndex(index + 1)
							window.scrollTo(0, 0)
						}}>
						{index + 1 === round.length ? 'Завершить' : 'Дальше'}
					</button>
				</>
			) : (
				<div className="rounded-3xl bg-card p-6 text-center">
					<h1 className="text-xl font-bold">Правильных ответов — {score} из {round.length}</h1>
					{mistakes.length > 0 && <button className="mt-5 font-bold text-emerald-deep" onClick={() => start(mistakes)}>Разобрать ошибки</button>}
					<button className="mt-5 w-full rounded-xl bg-emerald-deep py-3 text-white" onClick={() => setRound([])}>К словарю</button>
				</div>
			)}
		</main>
	)

	return (
		<main className="min-h-dvh px-5 pt-6 pb-[calc(112px+env(safe-area-inset-bottom))]">
			<h1 className="text-3xl font-extrabold text-emerald-deep">Практика</h1>
			{status ? (
				<p className="mt-5">{status} {status.startsWith('Не') && <button onClick={() => location.reload()}>Повторить</button>}</p>
			) : !words.length ? (
				<div className="mt-6 rounded-3xl bg-card p-6">
					<p>Пройди первый урок, чтобы добавить слова в словарь.</p>
					<Link className="mt-4 block font-bold text-emerald-deep" href="/learn">К урокам →</Link>
				</div>
			) : (
				<>
					<select aria-label="Тема" className="my-4 w-full rounded-2xl bg-card p-4 font-bold" value={topic}
						onChange={event => { setTopic(event.target.value); setQuery('') }}>
						<option value="">Все темы</option>
						{Array.from(new Set(words.map(word => word.topic)), name => <option key={name}>{name}</option>)}
					</select>
					<div className="grid grid-cols-2 gap-3 text-sm font-bold">
						<button className="tap rounded-2xl bg-emerald-deep p-4 text-white" onClick={() => start(pool)}>
							Повторить · {Math.min(10, pool.length)}
						</button>
						<button className="tap rounded-2xl bg-amber-100 p-4 text-emerald-dark disabled:opacity-60"
							disabled={!mistakes.length} onClick={() => start(mistakes)}>Ошибки · {mistakes.length}</button>
					</div>
					<h2 className="mt-7 mb-3 text-xl font-bold">Мой словарь · {visible.length}</h2>
					<input type="search" className="mb-4 w-full rounded-2xl bg-card p-4" dir="auto" placeholder="Поиск на русском или арабском"
						aria-label="Поиск в словаре" value={query} onChange={event => setQuery(event.target.value)} />
					{visible.some(word => !word.reading) && <div className="mb-3"><VoiceNote /></div>}
					{!visible.length && <p>Совпадений нет</p>}
					<ul className="divide-y divide-black/5 rounded-3xl bg-card px-4">
						{visible.map(word => (
							<li key={word.id} className="flex items-center justify-between gap-4 py-3">
								<span className="flex-1 text-sm">{word.ru}
									{word.reading && <span className="block text-xs text-muted">Предварительный разбор</span>}
									{word.mistake && <span className="block text-xs text-error">К повторению</span>}
								</span>
								{!word.reading && <Pronunciation compact text={word.ar} />}
								<span lang="ar" className="ar max-w-1/2 text-right text-2xl text-emerald-dark">{word.ar}</span>
							</li>
						))}
					</ul>
				</>
			)}
			<BottomNav active="practice" />
		</main>
	)
}
