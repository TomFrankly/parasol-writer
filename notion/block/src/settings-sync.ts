/**
 * Writer keeps its settings in the browser's storage and reads them as it starts. Here they live in a
 * Notion database: what changes in storage goes to its rows, and the rows go in storage. The
 * connection's token isn't one of them, so it never leaves the browser.
 *
 * A second visit starts from this browser's own copy and reads the rows meanwhile. `SENT` is what the
 * two last agreed on, which tells a change made here from one made somewhere else.
 */
import type { SettingsStore } from './types'

/** Each setting's row and the key Writer keeps it under. (A note's own settings are on the note: note-settings.ts.) */
export const SETTINGS: Record<string, string> = {
	Theme: 'parasol-writer:theme',
	Look: 'parasol-writer:look',
	General: 'parasol-writer:settings',
	Editor: 'parasol:writing',
	'CRT Mode': 'parasol-writer:crt',
	'Reading speed': 'parasol-writer:reading-speed',
	'Recent icons': 'parasol:recent-icons',
	Timer: 'parasol-writer:timer-settings',
	Folders: 'writer-notion:folders',
	Views: 'writer-notion:views',
	Properties: 'writer-notion:properties',
	Tags: 'writer-notion:tags',
	Covers: 'writer-notion:covers',
	'Tag icons': 'writer-notion:setting:tag-icons',
}
const SENT = 'writer-notion:sent'
const EVERY = 1000
/** What a row held before the last save, and when that was. */
const BEFORE = 'writer-notion:before'
/** How long Notion may still answer with what a row held before: that isn't a change made elsewhere. */
export const LATE = 60_000

const valid = (json: string) => {
	try {
		JSON.parse(json)
		return true
	} catch {
		return false
	}
}

export class SettingsSync {
	#rows = new Map<string, string>()
	/** What each row held when it and this browser last agreed. */
	#sent: Record<string, string> = {}
	#before: Record<string, { value: string; at: number }> = {}
	#read = false
	#busy = false
	/** This browser has settings from an earlier visit. */
	readonly known: boolean

	constructor(
		private store: SettingsStore,
		private storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
		private onerror: (message: string) => void,
		/** A setting changed on another device: its key, and what it was and is. */
		private onchange: (key: string, was: string | null, now: string | null) => void = () => {},
	) {
		const sent = storage.getItem(SENT)
		this.known = sent !== null && valid(sent)
		if (this.known) this.#sent = JSON.parse(sent!) as Record<string, string>
		const before = storage.getItem(BEFORE)
		if (before && valid(before)) this.#before = JSON.parse(before) as Record<string, { value: string; at: number }>
	}

	#now = (name: string) => this.storage.getItem(SETTINGS[name]) ?? ''
	#agree(name: string, value: string) {
		this.#sent[name] = value
		this.storage.setItem(SENT, JSON.stringify(this.#sent))
	}

	/** Reads the rows. One changed since the last visit goes in storage; else what's here stays, and is sent if it's new. */
	async load(): Promise<void> {
		const there = new Map<string, string>()
		// Oldest first: should two windows have made a row each, the newest is used.
		for (const { id, name, value } of await this.store.load()) {
			if (!SETTINGS[name]) continue
			this.#rows.set(name, id)
			there.set(name, value)
		}
		for (const [name, key] of Object.entries(SETTINGS)) {
			const value = there.get(name) ?? ''
			// The same as at the last visit, so anything different here is newer.
			if (this.known && value === (this.#sent[name] ?? '')) continue
			const before = this.#before[name]
			if (this.known && before && value === before.value && Date.now() - before.at < LATE) continue
			// Edited by hand into something Writer can't read: left for a person to put right.
			if (value && !valid(value)) {
				this.storage.removeItem(key)
				this.#agree(name, '')
				continue
			}
			const was = this.storage.getItem(key)
			if (value) this.storage.setItem(key, value)
			else this.storage.removeItem(key)
			this.#agree(name, value)
			if ((was ?? '') !== value) this.onchange(key, was, value || null)
		}
		if (!this.known) this.storage.setItem(SENT, JSON.stringify(this.#sent))
		this.#read = true
	}

	/** Sends what changed. One at a time, so a new row is only made once. */
	async send(): Promise<void> {
		if (this.#busy || !this.#read) return
		this.#busy = true
		try {
			for (const name of Object.keys(SETTINGS)) {
				const value = this.#now(name)
				if (value === (this.#sent[name] ?? '')) continue
				// Noted first: the page may be gone before Notion has answered.
				this.#before[name] = { value: this.#sent[name] ?? '', at: Date.now() }
				this.storage.setItem(BEFORE, JSON.stringify(this.#before))
				this.#rows.set(name, await this.store.save(name, value, this.#rows.get(name) ?? null))
				this.#agree(name, value)
			}
			this.onerror('')
		} catch (e) {
			this.onerror(`Preferences weren’t saved. ${(e as Error).message}`)
		} finally {
			this.#busy = false
		}
	}

	/** Looks for changes every second (storage says nothing to the window that made them), and as the page is left. */
	follow(): void {
		setInterval(() => void this.send(), EVERY)
		document.addEventListener('visibilitychange', () => void this.send())
	}
}
