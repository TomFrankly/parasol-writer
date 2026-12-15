/** How field types look in the UI: an icon each, and what the add menus list. */
import type { IconName } from '@parasolui/ui/icon'
import type { AutoKind, Field, FieldType } from '../core/model'
import type { FieldKinds, FieldKindSpec } from '../core/kinds'
import { TYPES } from '../core/types'

export const TYPE_ICON: Record<FieldType, IconName> = {
	text: 'lucide:type',
	number: 'lucide:hash',
	date: 'lucide:calendar',
	choice: 'lucide:circle-chevron-down',
	multi: 'lucide:tags',
	checkbox: 'lucide:square-check-big',
	url: 'lucide:link',
	email: 'lucide:mail',
	phone: 'lucide:phone',
	image: 'lucide:image',
	ref: 'lucide:at-sign',
}

/**
 * A field's icon: its kind's, when the source's registry (`kinds`) gives the kind one; else Σ for a
 * calculated field (`computed`), else its type's.
 */
export const fieldIcon = (f: { type: FieldType; computed?: string; kind?: string; auto?: AutoKind }, kinds?: FieldKinds): IconName =>
	(kinds?.of(f)?.icon as IconName | undefined) ?? (f.auto ? AUTO[f.auto].icon : f.computed ? 'lucide:sigma' : TYPE_ICON[f.type])

/** The auto properties (Field.auto) a source that stamps its rows can add, as Notion names them. */
export const AUTO: Record<AutoKind, { label: string; icon: IconName; type: FieldType }> = {
	id: { label: 'ID', icon: 'lucide:list-ordered', type: 'number' },
	created: { label: 'Created time', icon: 'lucide:clock', type: 'date' },
	edited: { label: 'Last edited time', icon: 'lucide:history', type: 'date' },
	'created-by': { label: 'Created by', icon: 'lucide:circle-user', type: 'text' },
	'edited-by': { label: 'Last edited by', icon: 'lucide:pen-line', type: 'text' },
}

/** What a ticked checkbox shows among a card's or list row's values: the property's own icon, else a tick. */
export const checkedIcon = (f: { icon?: string }): IconName => (f.icon as IconName | undefined) ?? 'lucide:check'

/**
 * The types a person can add from any view. An image is added only where the source can store a
 * picture, and a reference only to what the app's resolver can link (see `addChoices`).
 */
export const ADDABLE: FieldType[] = ['text', 'number', 'date', 'choice', 'multi', 'checkbox', 'url', 'email', 'phone']

/** One entry of the add menus and the Type submenu: a Parasol UI type, or one of the app's kinds. */
export type AddChoice = {
	/** Unique in the list: the type's name, or `kind:` and the kind's id. */
	key: string
	label: string
	icon: IconName
	/** The type a field of it is stored as. */
	type: FieldType
	/** The app's kind, when it is one. */
	kind?: FieldKindSpec
	/** What a new field of it starts with besides its type (a reference's `refKinds`), when it isn't a kind. */
	init?: Partial<Omit<Field, 'id' | 'type' | 'kind'>>
	/** The new field's name, when it isn't the type's ("Project" for a reference to projects). */
	name?: string
	/** Names it in test ids: the type, `kind-<id>` or `ref-<kind>`. */
	slug: string
}

/**
 * What the source and the app can add beyond ADDABLE: pictures (a source with `putImage`), references
 * to these kinds of thing, and auto properties (a source that stamps its rows, DataSource.stamps).
 */
export type AddExtras = { image?: boolean; refs?: { kind: string; label: string; icon?: string }[]; stamps?: boolean }

/**
 * What "+", Insert, New property and the header's Type submenu list, the same in all four: Parasol UI's
 * addable types (the registry's `addTypes`, when it names them), then the registry's addable kinds
 * in the order they were added. Without a registry, Parasol UI's types.
 */
export function addChoices(kinds?: FieldKinds, extras: AddExtras = {}): AddChoice[] {
	const base = kinds?.addTypes ?? ADDABLE
	const named = [...base.filter((t) => t !== 'image' && t !== 'ref'), ...(extras.image && (!kinds?.addTypes || base.includes('image')) ? (['image'] as const) : [])]
	const types = named.map((t): AddChoice => ({ key: t, label: TYPES[t].label, icon: TYPE_ICON[t], type: t, slug: t }))
	const refs = !kinds?.addTypes || base.includes('ref') ? (extras.refs ?? []) : []
	const linked = refs.map((r): AddChoice => ({ key: `ref:${r.kind}`, label: `${TYPES.ref.label} to ${r.label}`, icon: (r.icon as IconName | undefined) ?? TYPE_ICON.ref, type: 'ref', init: { refKinds: [r.kind] }, name: r.label, slug: `ref-${r.kind}` }))
	const auto = extras.stamps && !kinds?.addTypes ? (Object.keys(AUTO) as AutoKind[]).map((a): AddChoice => ({ key: `auto:${a}`, label: AUTO[a].label, icon: AUTO[a].icon, type: AUTO[a].type, init: { auto: a, readOnly: true }, name: AUTO[a].label, slug: `auto-${a}` })) : []
	const own = (kinds?.addable() ?? []).map((k): AddChoice => ({ key: `kind:${k.id}`, label: k.label, icon: (k.icon as IconName | undefined) ?? TYPE_ICON[k.type], type: k.type, kind: k, slug: `kind-${k.id}` }))
	return [...types, ...linked, ...auto, ...own]
}

/** Whether a field is what an entry adds: that kind, or that type with no kind the registry knows. */
export const isChoice = (c: AddChoice, f: { type: FieldType; kind?: string; refKinds?: readonly string[]; auto?: AutoKind }, kinds?: FieldKinds): boolean =>
	c.kind ? kinds?.of(f)?.id === c.kind.id : !kinds?.of(f) && f.type === c.type && f.auto === c.init?.auto && (!c.init?.refKinds || (f.refKinds?.length === 1 && f.refKinds[0] === c.init.refKinds[0]))
