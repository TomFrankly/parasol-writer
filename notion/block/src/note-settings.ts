/**
 * A note's own settings (Paper Mode, Hemingway Mode, CRT Mode, its text and its paper background). Writer keeps
 * them in the browser under the note's id. Here they also go in a text property on the note, so they
 * follow it to another device and into another folder.
 */
import { LATE } from './settings-sync'

/** Where Writer has them: as JSON, '' for a note with none of its own. */
export interface Screen {
	/** Reads them all once, and answers one note's by its key in Writer. */
	read(): (key: string) => string
	set(key: string, json: string): void
	/** The same settings always written the same way; '' for what can't be read. */
	tidy(json: string): string
}
/** What this browser and Notion last agreed on for a note, and what it was before that. */
type Agreed = { key: string; value: string; was?: string; at?: number }

const KEPT = 'writer-notion:note-settings'
const EVERY = 1000

export class NoteSettings {
	#agreed = new Map<string, Agreed>()
	/** Each note's key in Writer: its folder and its row. */
	#keys = new Map<string, string>()
	#busy = false
	#said = ''

	constructor(
		private storage: Pick<Storage, 'getItem' | 'setItem'>,
		private screen: Screen,
		private save: (page: string, json: string) => Promise<void>,
		private onerror: (message: string) => void = () => {},
	) {
		try {
			this.#agreed = new Map(Object.entries(JSON.parse(storage.getItem(KEPT) ?? '{}') as Record<string, Agreed>))
		} catch {
			// Nothing to go by: what Notion says is used.
		}
	}

	#waiting = false
	#keep() {
		if (this.#waiting) return
		this.#waiting = true
		queueMicrotask(() => {
			this.#waiting = false
			try {
				this.storage.setItem(KEPT, JSON.stringify(Object.fromEntries([...this.#agreed].filter(([, a]) => a.value || a.was))))
			} catch {
				// No room: Notion's answer is used at the next visit.
			}
		})
	}

	/** Where Writer has the note now. In another folder it has another key, and its settings go along. */
	at(page: string, key: string): void {
		this.#keys.set(page, key)
		const a = this.#agreed.get(page)
		if (!a || a.key === key) return
		const now = this.screen.read()(a.key)
		if (now) this.screen.set(key, now)
		this.screen.set(a.key, '')
		a.key = key
		this.#keep()
	}

	/** Takes in what the note's property says. */
	take(page: string, said: string | undefined): void {
		const key = this.#keys.get(page)
		// (No such property in this database: they stay in this browser.)
		if (said === undefined || !key) return
		const value = this.screen.tidy(said)
		const a = this.#agreed.get(page)
		if (!a) {
			// The first time here. With none in Notion, what this browser has is sent.
			if (value) this.screen.set(key, value)
			this.#agreed.set(page, { key, value })
			return this.#keep()
		}
		if (value === a.value || (value === a.was && Date.now() - (a.at ?? 0) < LATE)) return
		// Changed here too, a moment ago: that's sent next.
		if (this.screen.read()(key) !== a.value) return
		this.screen.set(key, value)
		this.#agreed.set(page, { key, value })
		this.#keep()
	}

	/** Sends what changed here. */
	async send(): Promise<void> {
		if (this.#busy) return
		this.#busy = true
		try {
			const read = this.screen.read()
			for (const [page, a] of this.#agreed) {
				// Only notes Notion still has.
				if (!this.#keys.has(page)) continue
				const now = read(a.key)
				if (now === a.value) continue
				const was = a.value
				// Agreed before it's sent: an answer on its way may still say what it was.
				Object.assign(a, { value: now, was, at: Date.now() })
				this.#keep()
				try {
					await this.save(page, now)
				} catch (e) {
					a.value = was
					this.#keep()
					throw e
				}
			}
			this.#said = ''
		} catch (e) {
			const message = `The note’s settings weren’t saved to Notion. ${(e as Error).message}`
			if (message !== this.#said) this.onerror(message)
			this.#said = message
		} finally {
			this.#busy = false
		}
	}

	/** Looks for changes every second, and as the page is left. */
	follow(): void {
		setInterval(() => void this.send(), EVERY)
		document.addEventListener('visibilitychange', () => void this.send())
	}
}
