import readings from '../../content/readings.json'

export type Passage = {
	ref: string
	meaning: string
	prefix?: string
	parts: { ar: string; ru: string }[]
}

export function passages(topic: string): Passage[] | undefined {
	if (Object.hasOwn(readings, topic)) return readings[topic as keyof typeof readings]
}

export function passageText(passage: Passage) {
	return [passage.prefix, ...passage.parts.map(part => part.ar)].filter(Boolean).join(' ')
}
