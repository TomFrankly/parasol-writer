/**
 * The notes' Tags, as the kit's data views have a property: a one-field source over the notes (a
 * multi-choice field whose options are the workspace's tags) and its view model, so Note Info
 * edits a note's tags with the views' property list and chip picker (PageProperties), and a list
 * row's placeholder with the same picker.
 *
 * The files stay the record. A pick is written to the note's front matter (`tags: [a, b]`, as
 * Obsidian writes it) through the edit history, so ⌘Z undoes it; the index then changes, and the
 * source loads it again.
 */
import { MemorySource, ViewModel } from '@parasolui/views'
import { makeView, type Field } from '@parasolui/views/core'
import type { Hue } from '@parasolui/tokens/hues'
import { withTags, TagsNotEditable } from './tags'
import type { Workspace } from './workspace.svelte'

export const TAGS_FIELD = 'tags'

export type NoteTagsHost = {
	readonly ws: Workspace
	/** Rewrites a note's text (open or not) as one undoable change. */
	change(id: string, edit: (text: string) => string): Promise<void>
	/** A tag's color, from its icon. */
	hueOf?(tag: string): Hue | undefined
	/** A note's tags couldn't be written (its front matter is in a form that can't be edited safely). */
	error?(message: string): void
}

export class NoteTags {
	readonly source: MemorySource
	readonly vm: ViewModel
	#key = ''

	constructor(private host: NoteTagsHost) {
		this.source = new MemorySource([this.#field()], this.#rows())
		// Options are added by typing a name in the picker (`editFields`); their list isn't edited here, and Tags is the only property.
		Object.assign(this.source, { updateField: undefined, addField: undefined, duplicateField: undefined, removeField: undefined })
		this.vm = new ViewModel(this.source, makeView(this.source.fields))
		this.#key = this.#keyOf()
		this.source.subscribe((c) => {
			if (!c.outside && !c.step) this.#written((c.changes ?? []).filter((r) => r.kind === 'update').map((r) => r.row))
		})
	}

	get field(): Field {
		return this.source.fields[0]
	}

	#field(): Field {
		return { id: TAGS_FIELD, name: 'Tags', type: 'multi', options: this.host.ws.tags.map((t) => ({ id: t.id, label: t.label, ...(this.host.hueOf?.(t.id) ? { hue: this.host.hueOf(t.id) } : {}) })) }
	}
	#rows() {
		return this.host.ws.notes.map((n) => ({ id: n.id, values: { [TAGS_FIELD]: n.tags.map((t) => t.toLowerCase()) } }))
	}
	#keyOf() {
		return JSON.stringify([this.host.ws.tags.map((t) => [t.id, t.label, this.host.hueOf?.(t.id)]), this.host.ws.notes.map((n) => [n.id, n.tags])])
	}

	/** Loads the workspace's notes and tags again, if they changed. Call it from an effect. */
	sync() {
		const key = this.#keyOf()
		if (key === this.#key) return
		this.#key = key
		this.source.load(this.#rows(), [this.#field()])
	}

	/** The source was edited (a tag picked, one added): each changed note's file takes it. */
	#written(rows: string[]) {
		const labels = new Map((this.field.options ?? []).map((o) => [o.id, o.label]))
		for (const id of rows) {
			const value = this.source.cell(id, TAGS_FIELD).value
			const tags = (Array.isArray(value) ? (value as string[]) : []).map((v) => labels.get(v) ?? v)
			this.host.change(id, (text) => withTags(text, tags)).catch((e: unknown) => {
				const note = this.host.ws.notes.find((n) => n.id === id)?.title ?? 'this note'
				this.host.error?.(e instanceof TagsNotEditable ? `Couldn’t change the tags of “${note}”: its front matter writes them in a way Parasol Writer can’t edit safely, so it was left as it is` : `Couldn’t change the tags of “${note}”: ${(e as Error).message}`)
				this.source.load(this.#rows(), [this.#field()])
			})
		}
	}

	/** A note's tags, by id. */
	of(note: string): string[] {
		const v = this.source.cell(note, TAGS_FIELD).value
		return Array.isArray(v) ? (v as string[]) : []
	}
	/** Sets a note's tags by id. */
	set(note: string, ids: string[]) {
		this.source.write([{ row: note, field: TAGS_FIELD, value: ids }], 'Edit Tags')
	}
	/** Adds a new tag by name to a note, as typing it into the picker does. */
	add(note: string, name: string) {
		const labels = new Map((this.field.options ?? []).map((o) => [o.id, o.label]))
		const now = this.of(note).map((id) => labels.get(id) ?? id)
		this.source.writeText([{ row: note, field: TAGS_FIELD, text: [...now, name.replace(/^#/, '')].join(', ') }], 'Edit Tags')
	}
}
