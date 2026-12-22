/**
 * Reference rows in packages/views/README.md: a field guide whose entries come from an API, each
 * with a fixed description on its page and one property (Seen) that is the reader's own.
 * CreatureGuide.svelte draws it. The README's snippets are regions of this file.
 */
import { MemorySource } from '@parasolui/views'
import type { Field } from '@parasolui/views/core'

/** An entry as the API sends it: its facts, and its description as plain text. */
export type CreatureEntry = { id: string; name: string; habitat: string; size: number; speed: number; strength: number; description: string }

export const ENTRIES: CreatureEntry[] = [
	{ id: '1', name: 'Emberwick', habitat: 'hills', size: 0.4, speed: 72, strength: 38, description: 'Its tail glows like a candle. It curls up by warm stones and sleeps through the day.' },
	{ id: '2', name: 'Mossling', habitat: 'forest', size: 0.3, speed: 30, strength: 45, description: 'Moss grows thick on its back. In a dry summer it buries itself to keep the moss green.' },
	{ id: '3', name: 'Tidepup', habitat: 'coast', size: 0.5, speed: 55, strength: 50, description: 'It plays in the surf at dawn and barks at gulls.\n\nA pod can be heard a mile out to sea.' },
	{ id: '4', name: 'Sparkwing', habitat: 'hills', size: 0.2, speed: 95, strength: 20, description: 'Its wings crackle in a storm. It flies only when the air is charged.' },
	{ id: '5', name: 'Stonebristle', habitat: 'caves', size: 1.1, speed: 15, strength: 90, description: '' },
]

// #region source
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true, readOnly: true },
	{
		id: 'habitat',
		name: 'Habitat',
		type: 'choice',
		readOnly: true,
		options: [
			{ id: 'hills', label: 'Hills', hue: 'orange' },
			{ id: 'forest', label: 'Forest', hue: 'green' },
			{ id: 'coast', label: 'Coast', hue: 'blue' },
			{ id: 'caves', label: 'Caves', hue: 'gray' },
		],
	},
	{ id: 'size', name: 'Size (m)', type: 'number', readOnly: true },
	// The reader's own: the one property they change.
	{ id: 'seen', name: 'Seen', type: 'checkbox' },
]

/** Plain text as a page: a paragraph per blank-line-separated part, none for no text. */
export function textDoc(text: string) {
	const parts = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
	if (!parts.length) return null
	return { type: 'doc', content: parts.map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })) }
}

/** The entries as rows, with each one's description as its page (`body`), never a property. */
export class CreatureSource extends MemorySource {
	// Made once: the page follows its document, so the same row gives the same object each time.
	#pages = new Map<string, ReturnType<typeof textDoc>>()
	constructor(entries: CreatureEntry[]) {
		super(
			FIELDS,
			entries.map((e) => ({ id: e.id, values: { name: e.name, habitat: e.habitat, size: e.size, seen: false } })),
		)
		for (const e of entries) this.#pages.set(e.id, textDoc(e.description))
		// The entries come from the API: no New row or Duplicate in the views.
		this.can.addRow = false
	}
	body(row: string) {
		return this.#pages.get(row) ?? null
	}
}
// #endregion

export const creatures = new CreatureSource(ENTRIES)
export const statsOf = (id: string) => ENTRIES.find((e) => e.id === id)
