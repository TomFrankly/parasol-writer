/**
 * The spell checker, on the main thread: asks the worker which words are wrong, a batch at a time,
 * and remembers the answers, so the editor's underlines are drawn from what is already known and
 * catch up a moment later. Holds the words you added (your dictionary, kept in this browser) and
 * the words you ignored (until the app closes).
 */
import { persisted } from '@parasolui/ui/persisted'
import { SvelteSet } from 'svelte/reactivity'
import { APP_KEY } from '../../theme-options'
import { appSettings } from '../app-settings.svelte'
import type { SpellReply, SpellRequest } from './spell-worker'

/** The dictionaries the app comes with (public/dictionaries). */
export const DICTIONARIES = [
	{ id: 'en_US', label: 'English (US)' },
	{ id: 'en_GB', label: 'English (UK)' },
	{ id: 'en_CA', label: 'English (Canada)' },
	{ id: 'en_AU', label: 'English (Australia)' },
] as const

export class Speller {
	/** Words you added: never underlined. */
	readonly custom = persisted<string[]>(`${APP_KEY}:dictionary`, [], (v) => Array.isArray(v) && v.every((w) => typeof w === 'string'))
	/** Words you ignored, until the app closes. */
	readonly ignored = new SvelteSet<string>()
	/** Opens Settings at Spelling (App.svelte gives it): the menu's Spelling Settings…. */
	openSettings: (() => void) | null = null

	#worker: Worker | null = null
	#next = 1
	#replies = new Map<number, (r: SpellReply) => void>()
	/** Per dictionary: each word looked up, and whether it is wrong. */
	#known = new Map<string, Map<string, boolean>>()
	#suggested = new Map<string, Promise<string[]>>()
	#asking = new Set<string>()
	#queued = new Set<string>()
	#timer: ReturnType<typeof setTimeout> | null = null
	#listeners = new Set<() => void>()

	get on(): boolean {
		return appSettings.current.spellcheck
	}
	get dictionary(): string {
		return appSettings.current.dictionary
	}
	#customSet = $derived(new Set(this.custom.current.map((w) => w.toLowerCase())))

	/** True if the word is wrong, false if right, undefined while it hasn't been looked up (it is asked for). */
	wrong(word: string): boolean | undefined {
		const lower = word.toLowerCase()
		if (this.#customSet.has(lower) || this.ignored.has(lower)) return false
		const known = this.#known.get(this.dictionary)?.get(word)
		if (known === undefined) this.#ask(word)
		return known
	}

	/** Up to `limit` spellings it might be, most likely first. */
	suggest(word: string, limit = 5): Promise<string[]> {
		// Looking one up takes a good part of a second, so the last few are kept: one asked for as the pointer comes to a word is there when it's right-clicked.
		const id = `${this.dictionary} ${limit} ${word}`
		let found = this.#suggested.get(id)
		if (!found) {
			found = this.#send({ kind: 'suggest', dictionary: this.dictionary, word, limit }).then((r) => {
				if (!r.suggestions) this.#suggested.delete(id)
				return r.suggestions ?? []
			})
			this.#suggested.set(id, found)
			if (this.#suggested.size > 50) this.#suggested.delete(this.#suggested.keys().next().value!)
		}
		return found
	}

	add(word: string) {
		const lower = word.toLowerCase()
		if (!this.#customSet.has(lower)) this.custom.current = [...this.custom.current, word].sort((a, b) => a.localeCompare(b))
		this.changed()
	}
	/** Adds a list of words at once; returns how many were new. */
	addAll(words: string[]): number {
		const seen = new Set(this.#customSet)
		const fresh: string[] = []
		for (const w of words) {
			const lower = w.toLowerCase()
			if (!w || seen.has(lower)) continue
			seen.add(lower)
			fresh.push(w)
		}
		if (fresh.length) this.custom.current = [...this.custom.current, ...fresh].sort((a, b) => a.localeCompare(b))
		this.changed()
		return fresh.length
	}
	remove(word: string) {
		this.custom.current = this.custom.current.filter((w) => w.toLowerCase() !== word.toLowerCase())
		this.changed()
	}
	ignore(word: string) {
		this.ignored.add(word.toLowerCase())
		this.changed()
	}

	/** Runs `fn` when what's wrong may have changed (an answer came, a word was added). */
	listen(fn: () => void): () => void {
		this.#listeners.add(fn)
		return () => this.#listeners.delete(fn)
	}
	/** Tells every editor to draw its underlines again. */
	changed() {
		for (const fn of this.#listeners) fn()
	}

	#ask(word: string) {
		const key = `${this.dictionary}\n${word}`
		if (this.#asking.has(key)) return
		this.#asking.add(key)
		this.#queued.add(word)
		this.#timer ??= setTimeout(() => this.#flush(), 30)
	}
	async #flush() {
		this.#timer = null
		const words = [...this.#queued]
		this.#queued.clear()
		const dictionary = this.dictionary
		const r = await this.#send({ kind: 'check', dictionary, words })
		if (r.error) {
			// The dictionary didn't load (offline on a first visit): ask again the next time.
			for (const w of words) this.#asking.delete(`${dictionary}\n${w}`)
			return
		}
		let known = this.#known.get(dictionary)
		if (!known) this.#known.set(dictionary, (known = new Map()))
		const wrong = new Set(r.wrong)
		for (const w of words) known.set(w, wrong.has(w))
		if (wrong.size) this.changed()
	}

	#send(req: SpellRequest extends infer R ? (R extends SpellRequest ? Omit<R, 'id'> : never) : never): Promise<SpellReply> {
		this.#worker ??= this.#start()
		const id = this.#next++
		return new Promise((resolve) => {
			this.#replies.set(id, resolve)
			this.#worker!.postMessage({ ...req, id } as SpellRequest)
		})
	}
	#start(): Worker {
		const w = new Worker(new URL('./spell-worker.ts', import.meta.url), { type: 'module' })
		w.onmessage = (e: MessageEvent<SpellReply>) => {
			const done = this.#replies.get(e.data.id)
			this.#replies.delete(e.data.id)
			done?.(e.data)
		}
		return w
	}
}

/** The app's one spell checker. */
export const speller = new Speller()
