/**
 * Field kinds: an app's own kinds of property, each stored as one of Parasol UI's types. A status is a
 * choice, a rating a number, a button a text field nobody types into. A field names its kind
 * (`Field.kind`), and the app's registry says what the kind does differently from its stored type.
 * A kind the registry doesn't know, or a source with no registry, is the stored type and nothing
 * more (Parasol UI's models stay permissive; apps add what they need).
 *
 * The app makes one registry and hands it to its source, so two sources on a page can differ and
 * nothing is kept at module level:
 *
 *   const kinds = fieldKinds([
 *     { id: 'status', type: 'choice', label: 'Status', icon: 'lucide:loader-circle', addable: true },
 *     { id: 'rating', type: 'number', label: 'Rating', icon: 'lucide:star', cell: Stars, editor: StarPicker },
 *   ])
 *   const source = new MemorySource(fields, rows, { kinds })     // or `source.kinds = kinds` on your own source
 *
 * (`fieldKinds` is @parasolui/views', where a kind also takes its `cell` and `editor` components; the
 * core's `FieldKinds` is the same registry without them, for a store, a CLI or a test.) Every core
 * function that reads a field's type takes the registry: the ones given a source read
 * `source.kinds` themselves (runQuery, summarize, copyText, pasteText, setAll), the ones given
 * fields take it as a last argument (`typeOf(f, kinds)`, `formatValue(v, f, kinds)`,
 * `newRule(f, kinds)`, `ruleApplies(rule, fields, kinds)`, `summariesFor(f, kinds)`).
 *
 * What a kind can change, and what stays the stored type's:
 *
 *   A kind sets                      Where it shows
 *   `label`, `icon`                  headers, property lists, menus, the Type submenu
 *   `def.format`                     a value as text: copy, CSV, search, the default cell, group "is" checks
 *   `def.parse`                      text as a value: typing, paste, fill, import, the kind's editor
 *   `def.compare`                    sorting, and group order where the kind has none
 *   `def.ops`                        the filter tests offered and run (named values: FilterOp.argChoices)
 *   `def.groups`, `groupOrder`,      grouping: a board's columns, a table's groups, empty groups,
 *   `groupList`, `groupOf`,          dragging a row to another group
 *   `intoGroup`
 *   `def.numeric`, `align`,          Sum and Average, the status bar's sum, end-aligned values,
 *   `freeText`                       whether a typed key starts the editor with that key
 *   `summaries`                      the calculations a column offers
 *   `cell`, `editor`, `live`         (@parasolui/views) how a value is drawn and edited, everywhere
 *   `addable`, `field`               listed in the add menus and the Type submenu; what a new one starts with
 *
 * Still the stored type's, whatever the kind: the shape of the stored value; what counts as empty
 * (isEmpty); whether a view can group by it (`groupable`: not an image, a link or the title); the
 * calendar's dates (date fields); a checkbox showing on a card or list row unticked too,
 * where other empty values are left out; Space on a checkbox; Edit options for a choice; the unit menu for a number; text
 * wrapping; a formula's reading of other fields' values; the page icon and page cover fields.
 */
import type { Field, FieldType } from './model'
import type { SummaryKind } from './summary'
import { TYPES, type TypeDef } from './types'

export type FieldKindSpec = {
	/** What `Field.kind` holds. */
	id: string
	/** The Parasol UI type its values are stored as: what a field of this kind added from a menu gets. */
	type: FieldType
	/** What menus and the Type submenu call it ("Status"). */
	label: string
	/** Its icon (an icon name, `lucide:star`), wherever a field's type icon shows. Left out: the stored type's (Σ for a calculated field). */
	icon?: string
	/**
	 * The parts of the stored type's definition this kind does its own way (see the table above);
	 * the rest is the stored type's. `ops` replaces the type's list: spread the type's in to keep
	 * them (`ops: [mine, ...TYPES.date.ops]`).
	 */
	def?: Partial<Omit<TypeDef, 'label'>>
	/** The calculations a column of this kind offers, given the stored type's: drop some, add its own (`SummaryKind`). */
	summaries?: (usual: SummaryKind[]) => SummaryKind[]
	/** Listed in the add menus ("+", Insert, New property) and the header's Type submenu, after Parasol UI's types. */
	addable?: boolean
	/** What a new field of this kind starts with (a status's options, `readOnly` for a button). */
	field?: Partial<Omit<Field, 'id' | 'type' | 'kind'>>
	/**
	 * What the item that opens the formula editor is called for a field of this kind ("Edit
	 * rollup"), in the column menu and Edit property: for a kind that keeps something other than a
	 * formula in `formula`. Left out: "Edit formula".
	 */
	formulaLabel?: string
}

export type FieldKindsOptions = {
	/**
	 * The Parasol UI types the add menus list before the kinds. Left out, every type a person can add;
	 * `[]` for an app whose kinds cover them all (its own "Select" in place of "Choice").
	 */
	addTypes?: FieldType[]
}

/** The read side of a registry: what the core asks of it. */
export interface KindDefs {
	/** A field's definition through its kind, or undefined when it has none the registry knows. */
	def(f: Field): TypeDef | undefined
}

export class FieldKinds<K extends FieldKindSpec = FieldKindSpec> implements KindDefs {
	#specs = new Map<string, K>()
	#defs = new Map<string, TypeDef>()
	readonly addTypes?: FieldType[]

	constructor(specs: K[] = [], options: FieldKindsOptions = {}) {
		for (const s of specs) this.add(s)
		this.addTypes = options.addTypes
	}

	/** Adds a kind, or replaces the one with the same id. Add kinds before the source is drawn: a view doesn't redraw for one added later. */
	add(spec: K): this {
		this.#specs.set(spec.id, spec)
		this.#defs.clear()
		return this
	}
	get(kind: string | undefined): K | undefined {
		return kind === undefined ? undefined : this.#specs.get(kind)
	}
	/** Every kind, in the order added. */
	all(): K[] {
		return [...this.#specs.values()]
	}
	/** A field's kind, when it names one the registry knows. */
	of(f: { kind?: string }): K | undefined {
		return this.get(f.kind)
	}
	/** The kinds the add menus list, in the order added. */
	addable(): K[] {
		return this.all().filter((k) => k.addable)
	}

	/**
	 * What a field's values mean: its stored type's definition with the kind's parts over it. The
	 * same object each time for a kind and a stored type, so it can be compared and cached.
	 */
	def(f: Field): TypeDef | undefined {
		const k = this.get(f.kind)
		if (!k) return undefined
		const key = `${k.id}\u0000${f.type}`
		let d = this.#defs.get(key)
		if (!d) this.#defs.set(key, (d = { ...TYPES[f.type], ...k.def, label: k.label }))
		return d
	}
}
