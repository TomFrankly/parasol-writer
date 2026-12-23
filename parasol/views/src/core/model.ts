/**
 * The data a view shows, described once for every kind of view (table, gallery, and later list,
 * board, calendar). A view never touches an app's own data: it reads and writes through a
 * `DataSource`, which an app implements over whatever it has (a spreadsheet's cells, a source's search
 * results, a Notion database). Nothing here knows about Svelte components or the DOM.
 */

import type { Hue } from '@parasolui/tokens/hues'
import type { RichParas } from './rich'
import type { PictureValue } from './picture'
import type { FieldKinds } from './kinds'

/**
 * The kinds of value a field can hold. Each has a definition in ./types. A source's first `image`
 * field is its views' cover unless the view picks another (Cards → Cover): the picture on each card
 * and list row, and a small one before each table row's title while its own column is hidden. A
 * sprite or an avatar needs nothing more than an image field holding its URL: the value is a URL
 * string (absolute, relative to the page like `./data/art/25.png`, or a `data:` URL), drawn in the
 * kit's Media frame in every layout and on the row page. It can also be a `Picture`
 * (@parasolui/ui/picture): the URL with its framing (a focal point and zoom, set with the page cover's
 * Reposition) and where it came from (a Commons picture's author and licence). A picture outside a view (a page's hero
 * art) is `Media` too (@parasolui/ui/media), never a raw `<img>`.
 */
/** What fills an auto property (Field.auto). */
export type AutoKind = 'id' | 'created' | 'edited' | 'created-by' | 'edited-by'

export type FieldType = 'text' | 'number' | 'date' | 'choice' | 'multi' | 'checkbox' | 'url' | 'email' | 'phone' | 'image' | 'ref'

/**
 * One of a choice (or multi-choice) field's options. `hue` is one of Parasol UI's category hues
 * (`Hue` in @parasolui/tokens/hues), so a misspelt one fails type checking. Options read from untyped
 * data (JSON, a file) go through `asHue(x)` (@parasolui/views), which gives undefined for anything that
 * isn't a hue; at run time an unknown string still draws, as gray (`choiceHue(option)`).
 */
export type Choice = {
	id: string
	label: string
	hue?: Hue
	/** The group the option is in (one of the field's `optionGroups`, by id). Left out, none. */
	group?: string
}

/**
 * A named group of a choice field's options (Notion's status groups: To-do, In progress, Complete),
 * set on any choice or multi-choice field. Each option is in one group at most (`Choice.group`).
 * A filter can test a whole group ("Status is Done", where Done holds Shipped and Archived).
 */
export type ChoiceGroup = {
	id: string
	label: string
	hue?: Hue
	/**
	 * What a row with an option of this group shows as, when a list draws the property as a checkbox
	 * (ListRows.check): unchecked, in between (a dash) or checked. Left out, nothing: shown as
	 * unchecked. A field can be drawn as a checkbox once one group counts as unchecked and one as
	 * checked (`checkGroups`).
	 */
	counts?: CheckState
}

/** A checkbox's three looks: unchecked, in between (a dash, part done) and checked. */
export type CheckState = 'unchecked' | 'between' | 'checked'

/**
 * How a choice field keeps its options in order (Notion's Sort: Manual, Alphabetical, Reverse
 * alphabetical). Manual is the order they're put in; the other two keep `options` sorted by name, so
 * a board's columns, a picker and the editor all follow it with no sorting of their own.
 */
export type OptionSort = 'manual' | 'alphabetical' | 'reverse'

/** `options` in the order `sort` keeps them in: by name for Alphabetical and Reverse alphabetical, as they are for Manual. */
export function sortOptions<T extends { label: string }>(options: T[], sort: OptionSort | undefined): T[] {
	if (!sort || sort === 'manual') return options
	const by = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
	const out = [...options].sort((a, b) => by.compare(a.label, b.label))
	return sort === 'reverse' ? out.reverse() : out
}

/**
 * A value as stored: text, a number, a date, a choice's id, a list of choice ids, a checkbox, a
 * ref's id (or a list of them, see ./refs), a picture (an image field's URL, or a `Picture` with
 * its framing and credit), or nothing.
 *
 * A date is a day, `YYYY-MM-DD`, or a moment, an ISO 8601 timestamp (`2026-11-20T10:27:01Z`,
 * `2026-11-20T10:27`; with no zone it's local time). A day shows as "Nov 20, 2026"; a moment
 * adds its local time, and its editor is a date-and-time field. Filters and month groups put a
 * moment on the local day it falls on.
 */
export type Value = string | number | boolean | string[] | RichValue | PictureValue | IconCellValue | PageTextCellValue | null

/**
 * A page's own text settings (a `pageText` field's value): @parasolui/ui/writing's PageText, described
 * here by shape. Each part left out follows the person's Settings › Writing.
 */
export type PageTextCellValue = { size?: number; font?: string; width?: number | 'full' | null; views?: 'full' | null }

/**
 * A page icon field's value (`pageIcon`) as an object: @parasolui/ui/icon-value's IconValue (a set's icon
 * in its colour, an emoji, a picture), described here by shape so the core imports nothing from
 * outside. The field may hold the icon as a string too ("lucide:house", "🚀", an address).
 */
export type IconCellValue =
	| { type: 'icon'; name: string; color?: string }
	| { type: 'emoji'; emoji: string; label?: string }
	| { type: 'picture'; src: string; title?: string }

/** Whether a value is an icon as an object (a set's icon, an emoji or a picture: IconCellValue). */
export function isIconCell(v: unknown): v is IconCellValue {
	if (!v || typeof v !== 'object' || Array.isArray(v)) return false
	const o = v as Record<string, unknown>
	return (o.type === 'icon' && typeof o.name === 'string') || (o.type === 'emoji' && typeof o.emoji === 'string') || (o.type === 'picture' && typeof o.src === 'string')
}

/** An icon as text (copied, searched, sorted): its name, the emoji or the address. */
export const iconCellText = (v: IconCellValue): string => (v.type === 'icon' ? v.name : v.type === 'emoji' ? v.emoji : v.src)

/**
 * A text field's value with marks: paragraphs of runs (bold, italic, underline, strikethrough, a
 * link), as @parasolui/ui/value's RichText draws them. Text with no marks stays a plain string; see
 * ./rich for reading, writing and the plain text of one.
 */
export type RichValue = { rich: RichParas }

export type Field = {
	id: string
	name: string
	type: FieldType
	/**
	 * The app's own kind of property (`status`, `rating`), where `type` is how its values are stored.
	 * The source's registry (`DataSource.kinds`, ./kinds) says what the kind does its own way: its
	 * icon and label, filters, sorting, groups, its cell and its editor. A kind the registry doesn't
	 * know, or a source with no registry, is the stored type and nothing more.
	 */
	kind?: string
	options?: Choice[]
	/** A choice or multi-choice field's groups of options, in order (ChoiceGroup). */
	optionGroups?: ChoiceGroup[]
	/** How the options are kept in order (OptionSort). Left out, Manual. */
	optionSort?: OptionSort
	/** The option (by id) a new row starts with: Notion's status default, on any choice or multi-choice field. Left out, none. */
	defaultOption?: string
	/** Fills in every row that has no typed value. Its syntax is the source's business. */
	formula?: string
	/** The row's name: shown first, as a gallery card's title, and in row labels. One per source. */
	primary?: boolean
	/** Can't be typed into (an image, a value from photo data, a search result). */
	readOnly?: boolean
	/**
	 * Worked out by the source, never typed (a rollup, a count, a median): what it is calculated from,
	 * in a sentence. Views set such fields apart from the ones you type in: a Σ icon, a muted value,
	 * no edit affordance, this text as its tooltip, and on a page a "Calculated" group of their own.
	 * Set `readOnly` too, so every view keeps edits out.
	 */
	computed?: string
	/**
	 * Filled in by the source, never typed (Notion's ID, Created time, Last edited time, Created by,
	 * Last edited by): `id` a number set once when a row is added and never reused (a `number`
	 * field), `created` and `edited` the moments it was added and last changed (`date`), and
	 * `created-by` and `edited-by` who did it (`text`). A source fills them where it says it can
	 * (DataSource.stamps); the field is `readOnly`.
	 */
	auto?: AutoKind
	/** An `id` property's prefix: "TASK" shows 123 as "TASK-123". */
	idPrefix?: string
	/** An `id` property's next number, kept with the field so a removed row's number isn't given again. */
	idNext?: number
	/** A short note on where the value comes from, for the column's menu. */
	note?: string
	/** What the field is for, in a sentence (Notion's and Airtable's field description): the header's tooltip. */
	description?: string
	/**
	 * A number's unit (`m`, `kg`, `%`, `$`), shown beside the value, muted, in every view. Name the field
	 * without it (`Height`, not `Height (m)`): a card labels a number with the field's name.
	 */
	unit?: string
	/**
	 * Where the unit sits. Left out, a currency (`$ € £ ¥`) goes before the number and anything else
	 * after (core/units.ts `unitAt`).
	 */
	unitAt?: 'before' | 'after'
	/**
	 * How a date shows. Left out, as a date ("Nov 12, 2026", with its time for a moment). `relative`
	 * (Notion's Relative date format) shows it from now ("5 minutes ago", "Yesterday 4:12 PM",
	 * "In 3 days"), kept current while it's on screen, with the exact date on hover (RelativeTime).
	 * `hide-year` is Full date without the year for a date in this year ("Nov 12"), so a list of recent dates reads short.
	 */
	dateFormat?: DateFormat
	/**
	 * What a value left empty shows as in every view, in place of nothing: "–" in a column of
	 * numbers, so a missing value reads as missing rather than a gap. Muted, and never a value
	 * (sorting, filtering, copying and Export see an empty value). For every type that shows text,
	 * a tag or a link; a checkbox and a picture show as they are. Left out, nothing shows.
	 */
	emptyText?: string
	/**
	 * A date's time of day, for a value that has one: 12-hour ("4:12 PM") or 24-hour ("16:12"). Left
	 * out, the locale's.
	 */
	timeFormat?: TimeFormat
	/**
	 * How a number shows (Notion's Number format): `commas` groups its thousands (1,000, the default),
	 * `plain` doesn't (1000). Left out, `commas`.
	 */
	numberFormat?: NumberFormat
	/** A number's decimal places (Notion's and Sheets' decimals), 0 to 8: every value shows that many. Left out, as many as it has (up to six). */
	decimals?: number
	/** A ref field that holds several refs (a list of ids) rather than one: its Limit, "No limit" (Notion's relation Limit). */
	many?: boolean
	/**
	 * A two-way relation (Notion's "Show on <database>"): the property on the related database that
	 * lists the same links from its end. `db` is that database as the app names it (a source's key),
	 * `id` its property, `name` that property's name. Both properties read and write one set of links:
	 * linking a task to a project lists the task on the project. Left out, the relation is one-way.
	 */
	reverse?: FieldReverse
	/**
	 * The rows' own numbers (a rule's No., an invoice number): while it shows, a table's gutter leaves
	 * out its row numbers, so the same numbers don't show twice.
	 */
	numbersRows?: boolean
	/** The kinds of thing a ref field points at (`epic`, `game`): what its picker searches and can create. Left out, any. */
	refKinds?: string[]
	/**
	 * How a date property's groups split its rows (GroupRule.dateBy): never saved on the field. The
	 * query sets it, and `weekStart`, on the copy of the field it groups by (core/view's groupField).
	 */
	dateBy?: import('./date-groups').DateBy
	/** The first day of a week group: Sunday (0, unset) or Monday (1). Set with `dateBy`. */
	weekStart?: 0 | 1
	/** A text field that holds plain text only (a phone number, a code): typed without marks. */
	plain?: boolean
	/**
	 * The property's own icon (an icon name, `lucide:bookmark`). An empty property's placeholder in a
	 * list row (ListRows.empty) shows it; left out, its type's icon.
	 */
	icon?: string
	/**
	 * The row's page cover: the picture across the top of its page, its own thing rather than any
	 * other picture property (as a Notion page's cover). One per source, an `image` field, `readOnly`;
	 * the page changes it in place (Add cover, Change, Reposition, Remove) through `putImage`. Views
	 * list it as a property, hidden until shown, and Cards → Cover can show it on cards.
	 */
	pageCover?: boolean
	/**
	 * The row's page icon (as a Notion page's): drawn before its title in every layout (a table's
	 * title cell, a list row, a card) and over the title on its page. One per source, a `text` field
	 * whose value is an icon: a string ("lucide:house", "🚀", an address) or an icon value
	 * (IconCellValue). A click on it opens the IconPicker to change or remove it, written through
	 * `write` like any value; on its page, Add icon sets one. `readOnly` shows it without the click.
	 * Views list it as a property, hidden until shown.
	 */
	pageIcon?: boolean
	/**
	 * The page's own Font Size, Font Style and Text Width (kept on each document): one
	 * per source, a `text` field whose value is `{ size?, font?, width? }` (@parasolui/ui/writing's
	 * PageText), everyone seeing the same. The page's ⋯ menu sets it; nothing set follows each
	 * person's Settings › Writing. Never shown as a property or searched.
	 */
	pageText?: boolean
	/**
	 * A page's place among its siblings in a page tree (a sidebar's order), a `number`, lower first:
	 * the app sets it when a page is moved or made. Never shown as a property or searched, as
	 * `pageText`.
	 */
	pageOrder?: boolean
	/**
	 * Where a stored source keeps this field's text in each row's search text (core/sql
	 * searchSlots): set by the server when a property is added or moved so the other rows' text
	 * stays as it is. Nothing set is its place among the searched fields.
	 */
	slot?: number
	/**
	 * The page cover's height on every page of the source (on the `pageCover` field): nothing is
	 * Medium, `fit` the picture's own shape, a number of px once dragged; `collapsed` shows it Small
	 * and keeps `size` for Expand; `ratio` (width ÷ height) is Lock aspect ratio, the shape kept as
	 * the page gets wider or narrower, in place of a fixed height. Set from the cover's ⋯ menu, its
	 * chevron and its bottom edge.
	 */
	coverHeight?: { size?: 'fit' | number; collapsed?: boolean; ratio?: number }
}

/**
 * How a date shows (Notion's Date format): `full` "Nov 12, 2026" (the default), `mdy` 11/12/2026,
 * `dmy` 12/11/2026, `ymd` 2026/11/12, `relative` from now ("5 minutes ago", "In 3 days"),
 * `hide-year` as Full date without the year for a date in this year ("Nov 12"; "Nov 12, 2025" in another year).
 */
export type DateFormat = 'full' | 'hide-year' | 'mdy' | 'dmy' | 'ymd' | 'relative'
/** A time of day's clock: `12h` (4:12 PM) or `24h` (16:12). */
export type TimeFormat = '12h' | '24h'
/** How a number's thousands show: `commas` (1,000) or `plain` (1000). */
export type NumberFormat = 'commas' | 'plain'
/** A two-way relation's other end (Field.reverse). */
export type FieldReverse = { db: string; id: string; name: string }

/**
 * A database a relation can point at, as Edit property's Related to lists it
 * (DataSource.relationTargets): its row `kind` (what `refKinds` holds), the app's key for it
 * (`db`, what a two-way relation's `reverse.db` names), its name and icon.
 */
export type RelationTarget = { kind: string; db: string; name: string; icon?: string; /** The source's own database (a relation to itself: Parent ↔ Sub-pages). */ self?: boolean }

/** Where one value comes from. */
export type Origin = 'typed' | 'formula' | 'none'

/** One field of one row, as a view shows it. */
export type CellData = {
	value: Value
	origin: Origin
	/** When a typed value hides a formula: what the formula would fill in. */
	formula?: Value
	/** Why the formula has no value here, in a sentence (FormulaRunner's error): the cell shows it. */
	error?: string
}

/**
 * Runs fields' formulas in a language of the app's choosing (`new MemorySource(fields, rows, {
 * formulas })`; @parasolui/formula/views makes one). Left out, a formula is a template: `{Field name}`
 * reads another field of the row.
 */
export type FormulaRunner = {
	/**
	 * `field`'s formula in one row. `read(id)` is another field's value in that row (typed, or its
	 * own formula's). An error leaves the value empty and says why.
	 */
	run(field: Field, fields: readonly Field[], read: (field: string) => Value): { value: Value; error?: string }
	/**
	 * The type a formula's values have, for a field that only ever shows its formula (a formula
	 * property: `readOnly` with a `formula`). `setFormula` gives the field this type. Left out, or
	 * undefined, the type stays.
	 */
	resultType?(formula: string, field: Field, fields: readonly Field[]): FieldType | undefined
}

/** A change to one value: a new typed value, or `revert` to drop the typed one (back to the formula). */
export type Edit = { row: string; field: string } & ({ value: Value; revert?: never } | { revert: true; value?: never })

/** A change typed as text, which the source parses for the field's type (and may add a choice for). */
export type TextEdit = { row: string; field: string; text: string }

export type CellRef = { row: string; field: string }

/** A row in a source's trash (DataSource.trashed): its id, when it was deleted (ms since 1970), and its stored values by field. */
export type TrashedRow = { id: string; deleted: number; values: Record<string, Value> }

/** What a source lets views do. Missing means no: a source without `edit` is read-only. */
export type Abilities = {
	edit?: boolean
	moveRows?: boolean
	/** Whether people can change the properties: add, rename, retype and delete them, and add options to a choice (typed, pasted or imported names that aren't options yet are left out without it). */
	editFields?: boolean
	undo?: boolean
	/**
	 * Whether a row opens as a page (Open, Enter, a double-click). The one ability that is on when
	 * missing, as every source's rows opened before it: a table of calculated values sets it false,
	 * having nothing to show beyond its row (CalculatedSource, design rule 79).
	 */
	open?: boolean
	/**
	 * Whether views offer to add rows (New row, Add row, Duplicate, Import a CSV). Like `open`, on
	 * when missing, so it only needs saying for a source that has `addRow` but whose rows come from
	 * code: a log written when something happens, rows fetched from an API. `false` hides every
	 * way to add one; the source's own `addRow` still works for the app.
	 */
	addRow?: boolean
	/**
	 * Whether views offer to delete rows (Delete, the row menu, the bulk bar, a page's menu), for a
	 * source that has `removeRows`. Left out, it follows `edit`: rows whose values can't be changed
	 * can't be deleted either. `true` with no `edit` lets people delete whole rows only (a log, a list
	 * of files); `false` keeps rows from being deleted while their values change.
	 */
	removeRows?: boolean
	/**
	 * Whether a property's changes (deleting one) are undo steps, when the source has `undo`. On when
	 * missing; `false` makes Delete property ask first (Dialog.Danger) instead of offering Undo, for a
	 * source whose property changes go to a server that can't take them back.
	 */
	undoFields?: boolean
	/**
	 * Whether a row's page offers its cover's height (Cover height for all pages, Lock aspect ratio,
	 * Collapse cover, dragging the bottom edge). On when missing, for any source with `updateField` and
	 * `putImage`, even with `editFields: false`: it's the cover's look, not a property to edit. Set it
	 * false for a source that doesn't keep `Field.coverHeight`; a height the app gives the field still shows.
	 */
	coverHeight?: boolean
}

/**
 * What changed in a source. `outside`: it came from elsewhere (a file written by a CLI or a dev
 * server, another window), not from an edit through the source. `rows` lists the rows touched
 * when the source knows; missing means any. `fields`: the fields themselves changed (one added,
 * removed, renamed, retyped, a formula or an option).
 *
 * `changes` says what happened to each row, when the source knows (MemorySource always sets it,
 * empty when nothing did): added, removed, or updated with the keys of the fields whose stored
 * values changed. A value a formula works out isn't listed when only its inputs changed: read it
 * again. `order`: rows moved (beyond the adds and removes). `step`: the change is an undo or a
 * redo of an earlier step, not a new one, or `none`: not an undo step at all (a page's text, whose
 * editor has its own undo; a row deleted from the trash for good).
 *
 *   source.subscribe(({ changes = [] }) => {
 *     for (const c of changes) if (c.kind === 'update' && c.fields.includes('caught')) …
 *   })
 */
export type SourceChange = { outside?: boolean; rows?: string[]; fields?: boolean; changes?: RowChange[]; order?: boolean; step?: 'undo' | 'redo' | 'none' }

/**
 * One row's change in a SourceChange. `fields`: the keys of the fields whose values changed (for
 * an `add`, the ones given values in the same step; empty for a `remove`). `body`: its page changed.
 */
export type RowChange = { row: string; kind: 'add' | 'remove' | 'update'; fields: string[]; body?: boolean }

/**
 * Steps in several sources that undo and redo as one (transactAll, sources/together.ts). A source
 * that keeps a step with a link calls `undone` after undoing it and `redone` after redoing it.
 */
export interface StepLink {
	undone(from: DataSource): void
	redone(from: DataSource): void
}

export interface DataSource {
	readonly fields: Field[]
	/** Every row's id, in the source's own order (in a spreadsheet, the order of its cells). */
	readonly rows: string[]
	readonly can: Abilities
	/**
	 * The app's field kinds (./kinds): what each `Field.kind` does differently from its stored type.
	 * Views and the core's functions read it from here, so two sources can have different kinds.
	 * Left out, every field is its stored type.
	 */
	readonly kinds?: FieldKinds
	cell(row: string, field: string): CellData
	/**
	 * Every row's value of a field, in `rows`' order (`column(f)[i]` is `rows[i]`'s): what a sort,
	 * filter, search or grouping over all the rows reads, in place of a `cell` per row. Don't change
	 * it. Read in a derived, it should wake that derived only when this field's values or the rows
	 * change, and hand back the same array while they haven't (the views keep what they work out
	 * from it, such as sort ranks, by the array). Optional: without it the views read `cell`.
	 */
	column?(field: string): readonly Value[]
	/** Applies edits as one step (one undo). */
	/** `merge`: a key; a write with the same key as the last one joins its undo step (typing, written as it's typed). */
	write(edits: Edit[], label?: string, merge?: string): void
	/**
	 * Parses text for each field's type and writes it. Empty text reverts. Text that isn't a value of
	 * the type is left out, its value staying as it was, and those edits are the answer, for the
	 * views to say so. A source that answers nothing is taken to have written them all.
	 */
	writeText(edits: TextEdit[], label?: string, merge?: string): TextEdit[] | void
	/** Moves rows (keeping their order among themselves) to spot `to`, counted in the order with them taken out. */
	moveRows?(ids: string[], to: number): void
	/**
	 * Runs several changes as one undo step. `link` ties that step to steps in other sources, so
	 * undoing or redoing it here does theirs too (transactAll, sources/together.ts); a step that
	 * changed nothing isn't kept when it has a link.
	 */
	transact?(label: string, change: () => void, link?: StepLink): void
	/** Adds an empty row at `at` (else last); returns its id. */
	addRow?(at?: number): string
	removeRows?(ids: string[]): void
	/**
	 * A trash, for a source that keeps rows deleted with `removeRows` to bring back later (Notion's
	 * Trash). The rows deleted and not back, newest first; read it in a derived and it wakes as rows
	 * are deleted and restored. Leave the three out for no trash: deleting then has only its Undo.
	 */
	trashed?(): TrashedRow[]
	/** Brings rows back from the trash, where they were, as one undo step. */
	restoreRows?(ids: string[]): void
	/** Deletes rows in the trash for good. Not an undo step: the views ask first. Its change event has them as removed (`step: 'none'`), for what the app saves. */
	purgeRows?(ids: string[]): void
	/** Puts every row in this order, as one step. */
	reorder?(order: string[]): void
	/** Gives `field` a formula; `typed: 'replace'` also drops every typed value in it so the formula shows everywhere. */
	setFormula?(field: string, formula: string | undefined, typed?: 'keep' | 'replace'): void
	/**
	 * Adds a field of a type; returns its id. `init`: what it starts with beside its type and name (a
	 * field kind's `kind` and options, when it's added from a menu). A source that ignores `init` gets
	 * it through `updateField` straight after.
	 */
	addField?(type: FieldType, name?: string, at?: number, init?: Partial<Omit<Field, 'id' | 'type'>>): string
	/**
	 * Changes a property's settings (`patch`: only what changed). With `can.editFields: false` it still
	 * gets the page cover's height (`coverHeight`; `can.coverHeight: false` stops that), so a source
	 * that handles only some settings passes the rest on (`super.updateField`, extending MemorySource).
	 * In development the console says when a source ignores one.
	 */
	updateField?(id: string, patch: Partial<Omit<Field, 'id'>>): void
	/**
	 * Deletes a property. For one side of a two-way relation (`Field.reverse`), `reverse` says what
	 * happens to the other side: `delete` it too, or `keep` it as a one-way relation that still holds
	 * the links (the default).
	 */
	removeField?(id: string, opts?: { reverse?: 'delete' | 'keep' }): void
	/**
	 * Moves a property in the source's own order: in front of `before`, or last (null). For a source
	 * that stores its properties' order (a new view lists them in it); the view's own order is the
	 * view's. Left out, reordering a view's properties changes only that view.
	 */
	moveField?(id: string, before: string | null): void
	/** Copies a property, with its settings and values, in beside it (Duplicate property); returns the copy's id. */
	duplicateField?(id: string): string | undefined
	/**
	 * The databases a relation can point at (Edit property › Related to). Left out, a relation keeps
	 * the database it points at and the editor doesn't offer to change it.
	 */
	relationTargets?(): RelationTarget[]
	/**
	 * Makes a relation two-way (`{ name }`: the property the related database gets, listing the same
	 * links from its end; `Field.reverse` then names it) or one-way again (null: that property is
	 * deleted). Left out, relations are one-way and the editor has no "Show on" switch.
	 */
	setReverse?(field: string, reverse: { name: string } | null): void
	/**
	 * A row's page: the rich text that opens with it (the editor's JSON), or null for none. Read as
	 * the page opens (and by a copy of the row): a source may fetch what only an open page needs here.
	 */
	body?(row: string): unknown
	/**
	 * Why a row's page couldn't be read, in a sentence, or null. The open page shows it with Try again
	 * (`loadBody`) in place of an editor, so nothing is typed over text that's there but wasn't read;
	 * `bodyLoaded` is false meanwhile.
	 */
	bodyError?(row: string): string | null
	/**
	 * Fetches a row's page, for a source that otherwise reads it only when the row opens: resolves
	 * once `body` answers with it (at once when it's here), rejects when it couldn't be read. Duplicate
	 * waits for it before it makes a copy. Left out, `body` always has the page, and a copy takes what it says.
	 */
	loadBody?(row: string): Promise<void>
	/**
	 * A row's page as a preview reads it (a card's or a list row's Page content, a card's First
	 * image in page): its opening, never what only an open page needs. A source whose `body` fetches
	 * something big (a book's whole text) answers here with what it has without it, so a screen of
	 * previews fetches none of it. Left out, previews read `body` (`previewBodyOf`).
	 */
	previewBody?(row: string): unknown
	/** Keeps a row's page. Not an undo step: the editor keeps its own history while it's open. */
	/** `outside`: the page is only being loaded (read from a file or a server), so the row wasn't edited: its Last edited time stays. */
	setBody?(row: string, doc: unknown, options?: { outside?: boolean }): void
	/**
	 * A row's page's editor's services over the global ones (`@parasolui/editor`'s `Services`: `pages`,
	 * the app's page tree, so a row's page can hold pages; `mentions`, so `@` finds the app's things).
	 * Typed by shape so the core imports nothing from the editor. Read when a page opens.
	 */
	editorServices?: object
	/**
	 * The app's own editor extensions for a row's page (`@parasolui/editor`'s `Extension`s, PageEditor's
	 * `extensions`): its block kinds, keys and plugins. Read when a page opens.
	 */
	editorExtensions?: readonly object[]
	/**
	 * One row's page's extensions, in place of `editorExtensions` when it answers (a collaborative
	 * page binds its editor to that page's shared document). Read when the page opens; undefined
	 * falls back on `editorExtensions`.
	 */
	editorExtensionsFor?(row: string): readonly object[] | undefined
	/**
	 * Keeps a picture for an image field (`null` takes it away). With it, a page's image values take
	 * a dropped, pasted or picked file and can be removed; the source stores the file where it likes
	 * and sets the field’s value (a URL) itself. A `Picture` (one picked from Commons, or a cover
	 * reframed) is kept as it is: its URL, framing and credit. Image fields stay `readOnly` (nothing
	 * types a picture); this is how they change.
	 */
	putImage?(row: string, field: string, file: Blob | PictureValue | null): void | Promise<void>
	/**
	 * What a photo says about itself that goes before `putImage` gets the file: where it was taken
	 * (`location`, the default), everything but what drawing it needs (`all`), or nothing (`keep`), for a
	 * photo map say. Anyone who can open the file can then read where it was taken.
	 */
	pictureMetadata?: 'location' | 'all' | 'keep'
	/**
	 * Fills auto properties (Field.auto): numbers each new row, and stamps when and by whom a row was
	 * added and last changed. The add menus offer ID, Created time and the rest only where it's set.
	 */
	stamps?: boolean
	/**
	 * Stores a file of the person's own (a picture uploaded as a row's page icon) where the source
	 * keeps files, and gives its address. Without it an uploaded icon is the file's object URL, which
	 * lasts until the page closes.
	 */
	uploadFile?(file: Blob, name?: string): Promise<string>
	/**
	 * Calls `listener` after each change; returns a function that stops it. A source whose data
	 * isn't Svelte state (a store over files) must have this: views redraw on each call.
	 */
	subscribe?(listener: (change: SourceChange) => void): () => void
	/**
	 * Its data is Svelte state, so a view redraws only the values that changed. Without it a source
	 * with `subscribe` redraws every value on each change (tracked.svelte.ts): fine for tens of rows,
	 * slow at hundreds. MemorySource sets it; `subscribe` is then only for listeners (saving).
	 */
	readonly reactive?: boolean
	undo?(): void
	redo?(): void
	/** The link of the step that undo (or redo) would take back next, if that step has one (transact's `link`). */
	linkAt?(which: 'undo' | 'redo'): StepLink | undefined
	readonly canUndo?: boolean
	readonly canRedo?: boolean
	/** Values still saving or that failed to save, for the marks on their cells (syncWrites, sources/sync.svelte.ts). */
	readonly sync?: CellSync
	/**
	 * Whether the source knows a row, for a source that holds only some of its rows (a query source:
	 * the rows near the screen, and rows opened by a link). Left out, a row is known when it's in `rows`.
	 */
	has?(id: string): boolean
	/** Whether a row's page has come, for a source that fetches it when it's opened. Left out, always. */
	bodyLoaded?(row: string): boolean
	/**
	 * How many rows there are in all, of which the source holds some: null until known. A view
	 * draws a stand-in (a grey row, `pendingRowId`) for each row counted here and not held, so its
	 * count and scrollbar are right from the start and don't jump as rows come.
	 *
	 * - Positional rows (`isPositional`), for a source that holds only the rows near the screen of a
	 *   query far longer than it holds (PagedSource, QuerySource): how many rows the query matches.
	 *   With `rowAt` and `positionOf`, the views work from this and the rows held, never from an
	 *   array as long as the query: `rows` is then only the rows held, in the query's order.
	 * - Rows in parts (`loading`): how many rows the source will hold once every part is in. The
	 *   stand-ins are the `total − rows.length` rows after the last one held.
	 */
	readonly total?: number | null
	/**
	 * Rows are still on their way: the source is being filled in parts (an app adding rows as it
	 * fetches or parses them: MemorySource's `loading`, `@parasolui/views/load-rows`). The views draw
	 * what's in at once, stand-ins for the rest when `total` says how many, and say that their
	 * sorts, filters, searches, groups and counts cover the rows in so far. A row that isn't in yet
	 * may still come (`isFilling`). Left out or false, every row is in.
	 *
	 * Each part makes a new `rows` array (and a new `column` array for each field). Made with
	 * `grown(before, after)` (core/columns, in `@parasolui/views/core`), the views add the part to
	 * what they kept for the rows before (each id's place, each column's distinct values, a sort's
	 * ranks, a search's matches) and a part costs its own rows; any other new array costs every row.
	 */
	readonly loading?: boolean
	/**
	 * Why the rows stopped coming before they were all in (a file that failed, a load that was
	 * stopped), in a sentence: the views say it under the rows they have. Null or left out, nothing
	 * went wrong. PagedSource sets it for a page it couldn't fetch.
	 */
	readonly error?: string | null
	/**
	 * The id of the row at position `i` of the query when it's held, else undefined (the views draw a
	 * stand-in there). Read in a derived, it wakes that derived when what's held changes.
	 */
	rowAt?(i: number): string | undefined
	/** Where a held row sits in the query, or -1 when it isn't held. */
	positionOf?(id: string): number
	/**
	 * Fetches the rows from position `from` to before `to` and answers their ids in order, for a paste,
	 * a fill or a clear over rows that aren't held yet: once it answers, `cell` and `write` know them.
	 */
	loadRows?(from: number, to: number): Promise<string[]>
	/**
	 * For a source that may hold only part of a value (a long list, cut to what a cell draws):
	 * undefined when all of every value in `cells` is here, else a promise for once it is. The views
	 * wait for it before a value is edited, copied or filled from, so the rest isn't written away.
	 */
	loadValues?(cells: CellRef[]): Promise<void> | undefined
}

/** Whether a source is positional: it gives its rows by position (`total`, `rowAt`, `positionOf`) rather than all in `rows`. */
export const isPositional = (s: DataSource | null | undefined): s is DataSource & Required<Pick<DataSource, 'rowAt' | 'positionOf'>> & { readonly total: number | null } =>
	!!s && typeof s.rowAt === 'function' && typeof s.positionOf === 'function'

/**
 * The rows of a view in order, as the selection and the keys walk them: an array (`rows`) for a
 * source that has every row, or a view over a positional source's held windows, `total` long,
 * whose unheld positions are stand-ins. Only `length`, `at(i)` for 0 ≤ i < length, and
 * `indexOf(id)` (-1 for a row that isn't held) are asked of it.
 */
export interface RowOrder {
	readonly length: number
	at(i: number): string | undefined
	indexOf(id: string): number
}

/** The rows `a` to before `b` of an order (clamped), as an array: costs b − a, never the whole order. */
export function orderSlice(o: RowOrder, a: number, b: number): string[] {
	if (Array.isArray(o)) return (o as string[]).slice(a, b)
	const out: string[] = []
	const end = Math.min(b, o.length)
	for (let i = Math.max(0, a); i < end; i++) out.push(o.at(i)!)
	return out
}

/** The row at `i` of an order, undefined outside it (never counted from the end, as `Array.at(-1)` is). */
export const orderAt = (o: RowOrder, i: number): string | undefined => (i >= 0 && i < o.length ? o.at(i) : undefined)

/** Whether a source knows a row (`DataSource.has`, else whether it's in `rows`). */
/** A row's page for a preview: `previewBody` where the source has it, else `body` (DataSource's). */
export const previewBodyOf = (s: Pick<DataSource, 'body' | 'previewBody'>, row: string): unknown => (s.previewBody ? s.previewBody(row) : s.body?.(row)) ?? null
export const hasRow = (s: DataSource, id: string) => (s.has ? s.has(id) : s.rows.includes(id))

/** Whether a source is being filled in parts (`loading`, and not positional): a row it doesn't hold yet may still come. */
export const isFilling = (s: DataSource | null | undefined): boolean => !!s?.loading && !isPositional(s)

/** How many rows a source filling in parts has still to come (`total − rows.length`); 0 when it isn't filling or doesn't say. */
export function rowsToCome(s: DataSource): number {
	if (!isFilling(s) || typeof s.total !== 'number') return 0
	return Math.max(0, s.total - s.rows.length)
}

/** Which values are still saving (`pending`), failed to save (`failed`) or saved a moment ago (`saved`, a tick); undefined after that. */
export interface CellSync {
	cellState(row: string, field: string): 'pending' | 'failed' | 'saved' | undefined
}

/** A field no view lists or searches: a page's text settings (`pageText`) or its place in a page tree (`pageOrder`). */
export const isUnlisted = (f: Pick<Field, 'pageText' | 'pageOrder'>) => !!(f.pageText || f.pageOrder)
export const fieldById = (s: { fields: Field[] }, id: string) => s.fields.find((f) => f.id === id)
export const primaryField = (s: { fields: Field[] }) => s.fields.find((f) => f.primary) ?? s.fields.find((f) => f.type === 'text')
/** Whether views may change the source's values. */
export const isWritable = (s: { can: Abilities }) => !!s.can.edit
/** True when a typed value hides a formula. */
export const isOverride = (c: CellData) => c.origin === 'typed' && c.formula !== undefined
