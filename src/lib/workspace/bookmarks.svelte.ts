/**
 * Bookmarked notes (the bookmark in a note's bar), in the order they're shown: newest first, until
 * dragged into another. Kept in this browser by note id, never in the notes; a note renamed or
 * moved keeps its bookmark (`moved`), and one that's gone is skipped where they're listed.
 */
import { persisted } from '@parasolui/ui/persisted'

class Bookmarks {
	private saved = persisted<string[]>('parasol-writer:bookmarks', [], { valid: (v) => Array.isArray(v) && v.every((x) => typeof x === 'string') })

	get ids(): string[] {
		return this.saved.current
	}
	has(id: string | null | undefined): boolean {
		return !!id && this.saved.current.includes(id)
	}
	toggle(id: string) {
		this.saved.current = this.has(id) ? this.saved.current.filter((x) => x !== id) : [id, ...this.saved.current]
	}
	/** Puts the bookmarks in this order (a drag in the list). */
	order(ids: string[]) {
		const rest = this.saved.current.filter((x) => !ids.includes(x))
		this.saved.current = [...ids.filter((x) => this.saved.current.includes(x)), ...rest]
	}
	moved(move: (id: string | null) => string | null) {
		const next = this.saved.current.map((id) => move(id) ?? id)
		if (next.some((id, i) => id !== this.saved.current[i])) this.saved.current = next
	}
}

export const bookmarks = new Bookmarks()
