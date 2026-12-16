/**
 * Back and Forward between notes, as a browser's: every note shown is a step, and Back/Forward walk
 * them (⌘[ and ⌘]). A note that's gone (trashed, or renamed away) is skipped. One history for the
 * window, whichever pane showed the note.
 */
export class NoteNav {
	back = $state<string[]>([])
	forward = $state<string[]>([])
	#at: string | null = null
	/** The step Back/Forward is taking: showing it adds nothing. */
	#walking: string | null = null

	/** A note shown (or none). */
	saw(id: string | null) {
		if (!id || id === this.#at) return
		if (id === this.#walking) {
			this.#walking = null
		} else {
			if (this.#at) this.back = [...this.back, this.#at].slice(-100)
			this.forward = []
		}
		this.#at = id
	}

	/** Notes renamed or moved (`move` gives an id's new one, or null): their steps follow them. */
	moved(move: (id: string) => string | null | undefined) {
		const swap = (ids: string[]) => ids.map((x) => move(x) || x)
		this.back = swap(this.back)
		this.forward = swap(this.forward)
		if (this.#at) this.#at = move(this.#at) || this.#at
	}

	/** The note Back (or Forward) goes to, past notes that are gone; null when there's none. */
	#walk(dir: 'back' | 'forward', exists: (id: string) => boolean): string | null {
		const from = dir === 'back' ? [...this.back] : [...this.forward]
		const other = dir === 'back' ? [...this.forward] : [...this.back]
		let id: string | undefined
		while ((id = from.pop()) !== undefined && (!exists(id) || id === this.#at));
		if (id === undefined) return null
		if (this.#at) other.push(this.#at)
		if (dir === 'back') ((this.back = from), (this.forward = other))
		else ((this.forward = from), (this.back = other))
		this.#walking = id
		return id
	}
	goBack = (exists: (id: string) => boolean) => this.#walk('back', exists)
	goForward = (exists: (id: string) => boolean) => this.#walk('forward', exists)
	canBack = (exists: (id: string) => boolean) => this.back.some((x) => exists(x) && x !== this.#at)
	canForward = (exists: (id: string) => boolean) => this.forward.some((x) => exists(x) && x !== this.#at)
}
