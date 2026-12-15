/**
 * The spell checker's worker: loads a Hunspell dictionary (public/dictionaries) into Typo.js and
 * answers which words are wrong and what they might be, off the main thread. Building a large
 * dictionary takes a moment and checking a long note takes many lookups, so typing never waits.
 */
import Typo from 'typo-js'
import { caseLike, spellings } from './words'

export type SpellRequest =
	| { id: number; kind: 'check'; dictionary: string; words: string[] }
	| { id: number; kind: 'suggest'; dictionary: string; word: string; limit: number }
export type SpellReply = { id: number; wrong?: string[]; suggestions?: string[]; error?: string }

const engines = new Map<string, Promise<Typo>>()

function engine(dictionary: string): Promise<Typo> {
	let e = engines.get(dictionary)
	if (!e) {
		const base = `/dictionaries/${dictionary}/${dictionary}-large`
		const text = (url: string) => fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`Couldn’t load the ${dictionary} dictionary`))))
		e = Promise.all([text(`${base}.aff`), text(`${base}.dic`)]).then(([aff, dic]) => new Typo(dictionary, aff, dic))
		e.catch(() => engines.delete(dictionary))
		engines.set(dictionary, e)
	}
	return e
}

self.onmessage = async (e: MessageEvent<SpellRequest>) => {
	const r = e.data
	try {
		const typo = await engine(r.dictionary)
		if (r.kind === 'check') {
			const reply: SpellReply = { id: r.id, wrong: r.words.filter((w) => !spellings(w).some((s) => typo.check(s))) }
			self.postMessage(reply)
		} else {
			const seen = new Set<string>()
			const suggestions: string[] = []
			for (const s of typo.suggest(r.word.toLowerCase(), r.limit + 3)) {
				const key = s.toLowerCase()
				if (seen.has(key)) continue
				seen.add(key)
				suggestions.push(caseLike(s, r.word))
			}
			self.postMessage({ id: r.id, suggestions: suggestions.slice(0, r.limit) } satisfies SpellReply)
		}
	} catch (err) {
		self.postMessage({ id: r.id, error: (err as Error).message } satisfies SpellReply)
	}
}
