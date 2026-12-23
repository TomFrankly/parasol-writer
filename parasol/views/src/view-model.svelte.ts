/**
 * One view of one source, live: the view's settings, what they make of the source's rows (the
 * query), the fields that show, the selection, and the actions every kind of view shares. A table
 * and a gallery over the same model show the same rows and the same selection.
 */
import type { EdgeFade } from '@parasolui/ui/list'
import type { Abilities, CellRef, DataSource, Field, RowOrder, SourceChange, Value } from './core/model'
import { fieldById, isFilling, isPositional, orderAt, orderSlice, primaryField, rowsToCome, sortOptions } from './core/model'
import { eachRowOnce } from './core/once-rows'
import { allRows, holdGroupOrder, rowComparator, runQuery, visibleRows, type QueryResult } from './core/query'
import { pinRows } from './core/hold'
import { isGrown } from './core/columns'
import { PAGED_LAYOUTS, comingOrder, isPendingRow, pageQueryOf, pendingRowAt, pendingRowId, positionalOrder } from './core/paged'
import { isPaged } from './sources/paged.svelte'
import { queryOfView, groupKeysOf } from './core/remote-query'
import type { FilterItem } from './core/view'
import type { ArrangeRequest, Arranged } from './sources/query.svelte'
import { summarize as summarizeRows } from './core/summary'
import { sortIntoPlace } from './core/sort-once'
import { dirLabel } from './toolbar/rule-words'
import { parentId, subitemDisplay } from './core/subitems'
import { Selection } from './selection.svelte'
import { boundOn, tracked } from './tracked.svelte'
import { warnDropped } from './dropped-settings'
import {
	newId,
	hideRows,
	openIn,
	orderMoves,
	peekListView,
	peekShows,
	rowsSaid,
	viewWords,
	filterRules,
	ruleApplies,
	type ViewNouns,
	newRowValues,
	shownFields,
	syncFields,
	toggleGroup,
	toggleSubgroup,
	unhideRows,
	type OpenIn,
	type SortRule,
	type ViewConfig,
	type ViewKind,
	calendarOf,
	filterCount,
	groupField,
} from './core/view'

/**
 * A source that arranges (QuerySource with `supports.group`): it answers a view's groups, each
 * group's first rows and its calculations itself, so every layout shows over it.
 */
type ArrangingSource = DataSource & {
	readonly paged: true
	supports: { group?: boolean }
	arranged: Arranged | null
	arrangedFresh: boolean
	arrange(r: ArrangeRequest): void
	unarrange(): void
	summarize(query: ArrangeRequest['query'], list: { field: string; kind: string }[]): Record<string, string> | undefined
}
const arranging = (s: DataSource): s is ArrangingSource => isPaged(s) && (s as Partial<ArrangingSource>).supports?.group === true && typeof (s as Partial<ArrangingSource>).arrange === 'function'
/** Rows each group holds at first over a source that arranges, when the view sets no load limit (Notion's: 25 a board column, 50 elsewhere); a calendar and a graph hold their rows at once, up to this many. */
const ARRANGE_LIMIT: Record<ViewKind, number> = { board: 25, table: 50, list: 50, gallery: 50, calendar: 20000, graph: 20000 }

/** How the open row shows: beside the view, in a dialog over it, or in its place (core/view's OpenIn). */
export type OpenAs = OpenIn
import { blankCells, clearCells, copyBlock, exportCSV, fillDown, fillSeries, importCSV, overridesInField, pasteBlock, setAll, writable, type CSVOptions, type ImportResult, type Pasted } from './core/commands'
import { isBlock, parseTSV } from './core/clipboard'
import { CELLS_TYPE, copyCells, readCells, type CopiedCells } from './core/cells'
import { copyParts } from './put-on-clipboard'
import { refResolver } from './core/refs'
import { editText, formatValue, givesNumber, isEmpty, NO_GROUP, typeOf } from './core/types'
import { isRich, plainText } from './core/rich'
import type { ToasterStore } from '@parasolui/ui/toast'
import { addChoices, fieldIcon, type AddChoice } from './parts/field-ui'
import { kindOf, type FieldKind } from './parts/field-kinds'
import type { IconName } from '@parasolui/ui/icon'
import type { ViewMore } from './toolbar/more-items'
import { registerUndo, type UndoRegistration } from '@parasolui/ui/undo'
import { tick, untrack, type Snippet } from 'svelte'
import { HUES, type Hue } from '@parasolui/tokens/hues'
import { SvelteSet } from 'svelte/reactivity'

/**
 * Takes a collected view model's listener off its source (the listener holds the model weakly; see
 * the constructor). It holds the unsubscribe weakly too: that closure is the source's, and a source
 * can reach its model (an app's own listener on it that uses the model), so holding it here would
 * keep the pair for good. While the source lives, its listener keeps the unsubscribe alive.
 */
const collected = new FinalizationRegistry<WeakRef<() => void>>((stop) => stop.deref()?.())

/** A change to the view itself that undo can take back, placed after `at` source steps. */
type ViewStep = { at: number; undo: () => void; redo: () => void }

/** Which rows a Sort once puts in order (ViewModel.sortOnce): a parent's sub-items, a group's rows, or the view's; `subitems`: their sub-items too. */
export type SortOnceScope = {
	parent?: string
	group?: string
	subitems?: boolean
}

/**
 * What's selected in a view, for the app's own actions (ViewHost's `selection()`): an action in the
 * app's ActionRegistry acts on `targets`, so it works on selected rows as it does on the open one.
 */
export type ViewSelection = {
	/** The selected rows (a table's row gutter, cards picked with ⌘ or Shift, a box, ⌘A), in the view's order. */
	rows: string[]
	/**
	 * The row the keys are on: in a table the selected value's row; else the one selected row, the
	 * anchor of several, or with none selected the open row. Null when there's none.
	 */
	cursor: string | null
	/** The rows an action takes: the selected rows, else the rows of a table's selected values, else the cursor's row. */
	targets: string[]
}

/**
 * How the filter bar names a view's scope (ViewConfig.scope), in the app's own words: the chip's
 * text ("In Website relaunch"), a tooltip saying why the view shows only that, and an icon.
 */
export type ScopeChip = { label: string; tooltip?: string; icon?: IconName }
export type Panel = 'fields' | 'filter' | 'sort' | 'group' | null
/** A page of the view's settings panel (ViewSettings): its first page, or one it drills into. */
export type SettingsPage = 'root' | 'layout' | 'fields' | 'filter' | 'sort' | 'group' | 'property'
/** A right-click: where, and on what (a row, and in the table the value under the pointer). */
/** Where the right-click menu opens and what for; `keyboard` (⇧F10, the ContextMenu key) puts focus on its first row. */
/** A fill-handle drag (Selection's `endStretch`): the rows it began with, the rows it added above or below them, and its columns. */
export type FillStretch = {
	from: string[]
	into: string[]
	fields: string[]
	up: boolean
}

/** The arrow keys, as `KeyboardEvent.key` names them. */
export type Arrow = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'

export type MenuAt = {
	x: number
	y: number
	row: string
	field?: string
	keyboard?: boolean
}
/** ViewHost's `rowDrop`: rows dragged out of the view onto the app's own targets (a sidebar's folders). */
export type RowDrop = {
	/** Whether the target (a `data-row-drop` value) takes these rows; every target does when left out. */
	accepts?: (rows: string[], target: string) => boolean
	/** The rows were dropped on the target. */
	drop: (rows: string[], target: string) => void
}
/**
 * ViewHost's `deleteWords`: the app's own words for deleting rows, for a source whose deleted rows
 * go somewhere they can be brought back from (a Trash), as macOS says Move to Trash.
 */
export type DeleteWords = {
	/** The row menu's, the page menu's, the bulk bar's and the command palette's item, in place of "Delete" ("Move to Trash"). */
	label: string
	/** The toast's title once rows are deleted, from what went (a row's name, or "3 rows"), in place of "Deleted …" ("Moved … to the Trash"). */
	done: (what: string) => string
}
/** What an app's row-menu items (ViewHost's `menu`) are for: the row asked about, the rows an item takes (the selected rows when it's one of them), and the value under the pointer in a table. */
export type RowMenuFor = { row: string; rows: string[]; field?: string }
/**
 * What ViewHost's `cardCover` gets for one card: the row, its picture (`src`, null for none) with
 * its width and height when known, whether the card keeps its own height (masonry, a board), and
 * `picture`, the card's own picture to draw as it would have been (lazy, holding its shape).
 */
export type CardCover = {
	id: string
	src: string | null
	width?: number
	height?: number
	own: boolean
	picture: Snippet
}
/**
/** What an app's formula editor gets (ViewHost's `formulaEditor`): the field, and how to close it. */
export type FormulaEditorFor = { field: Field; close: () => void }

/**
 * One of the app's own items in a property's header menu (ViewHost's `fieldMenu`): "Edit formula"
 * in an app whose formulas are its own. `id` tells the items apart (two may share a label) and is
 * in the item's `data-testid`, `header-item-<id>`.
 */
export type FieldMenuItem = {
	id: string
	label: string
	icon?: IconName
	disabled?: boolean
	run: () => void
}

/** What a read-only view leaves out of its source: every way to change the rows, the properties or a page. */
const WRITES = new Set<PropertyKey>(['addRow', 'removeRows', 'moveRows', 'reorder', 'restoreRows', 'purgeRows', 'trashed', 'addField', 'updateField', 'removeField', 'moveField', 'duplicateField', 'setFormula', 'setReverse', 'setBody', 'putImage', 'uploadFile', 'undo', 'redo'])
/** A read-only view's abilities: nothing to edit, move, add or undo; opening rows as the source says. */
const READ_ONLY: Partial<Abilities> = { edit: false, editFields: false, moveRows: false, addRow: false, removeRows: false, undo: false }

/**
 * The source as the views see it. One that says `can.addRow: false` is without `addRow`, so every way
 * a view adds a row (New row, Add row, Duplicate, Import) is left out by the one check it already
 * makes. A read-only view's (ViewHost's `readOnly`) is without every way to change anything
 * (WRITES) and says so in `can`, so each control that edits is left out by the check it already
 * makes for a source that can't. Read when the view model is made: set both before the view is drawn.
 *
 * In development `updateField` also says when the app's source (`own`) ignores what it was sent.
 */
function asViewed<S extends DataSource>(source: S, readOnly: boolean, own: DataSource): S {
	const hide = readOnly ? WRITES : source.can.addRow === false && source.addRow ? new Set<PropertyKey>(['addRow']) : null
	const updateField = import.meta.env?.DEV && !readOnly && own.updateField ? warnDropped(own) : null
	if (!hide && !updateField) return source
	const bound = boundOn(source)
	/** One read-only `can` per `can` the source has, so a read gives the same object while it stays. */
	const cans = new WeakMap<Abilities, Abilities>()
	return new Proxy(source, {
		get(target, prop) {
			if (hide?.has(prop)) return undefined
			// On the source itself (not the proxy), so its private fields and getters work.
			const v = Reflect.get(target, prop, target)
			if (updateField && prop === 'updateField') return v && updateField
			if (readOnly && prop === 'can') {
				let c = cans.get(v as Abilities)
				if (!c) cans.set(v as Abilities, (c = { ...(v as Abilities), ...READ_ONLY }))
				return c
			}
			return bound(v)
		},
		has: (target, prop) => !hide?.has(prop) && Reflect.has(target, prop),
	})
}

/** No rows (ViewModel.editingRows when nothing is being edited). */
const NONE: ReadonlySet<string> = new Set()
/** The most rows not loaded yet that one paste, clear, fill or copy fetches (`held`). */
const MANY_ROWS = 5000

/** Whether two results show the same: each of their parts the same list or count. */
const sameResult = (a: QueryResult, b: QueryResult) => {
	const ka = Object.keys(a) as (keyof QueryResult)[]
	return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k])
}

export class ViewModel {
	/** The toolbar panel that's open, so a column's menu can open Filter for it. */
	panel = $state<Panel>(null)
	/** The view's settings panel, docked at the view's end: the page it shows, or null when it's shut. */
	settings = $state<SettingsPage | null>(null)
	/** A line about the last change ("Cleared 3 values"), with Undo (or, after an undo, Redo) beside it. */
	note = $state('')
	/** What the note's button does: undo the change it names, or redo what was just undone. */
	noteOffers = $state<'undo' | 'redo'>('undo')
	/** The view's own element (each layout sets it), which focus goes back to after a menu or the bulk bar acts. */
	root: HTMLElement | null = null
	/** Focus is held for the layout being drawn (a table's side peek list): it takes focus as it sets `root`. */
	focusNext = false
	/** ViewHost's element (the view and its row page): closing a page with focus in it puts focus back in the view. */
	host: HTMLElement | null = null
	/** Where a delete says what went, with Undo (design rule 97): the app's toaster, or ViewHost's own. */
	toaster: ToasterStore | null = null
	/** The delete toast showing, while Undo would still bring those rows back. */
	#deleteToast: string | null = null
	/** The layout's own keys (each layout sets it), for ViewHost to hand a key pressed while focus was nowhere. True when it acted. */
	keys: ((e: KeyboardEvent) => boolean) | null = null
	/** The field whose formula is being edited. */
	formulaFor = $state<string | null>(null)
	/** The choice field whose options are being edited. */
	/**
	 * Edit property as a popover (PropertyPopover): the property, and the element it opens beside (a
	 * column's header, a page's property name). Null when it's shut.
	 */
	propertyFor = $state<{ field: string; anchor: HTMLElement | null } | null>(null)
	/** The property the view settings' Edit property page shows (`settings === 'property'`). */
	settingsField = $state<string | null>(null)
	/** The property Delete property is asking about (a source that can't undo it, or a two-way relation). */
	deletingField = $state<string | null>(null)
	/** The rows a Custom sort… asks to put in order (SortOnceDialog): set by the Sort once menus. */
	sortAsk = $state<SortOnceScope | null>(null)
	/** Trash is open (⋯ → Trash, on a source with a trash: DataSource.trashed). */
	trashOpen = $state(false)
	/** The right-click menu that's open. */
	menu = $state<MenuAt | null>(null)
	/** The row open as a page, beside the view ('side') or in place of it ('page'). */
	opened = $state<string | null>(null)
	openAs = $state<OpenAs>('side')
	/** The open row shows in the side pane beside the view (ViewHost sets it): a table may show as a list then (`layout`). */
	peeking = $state(false)
	/** The layout drawn: the view's own, or a list while a table's side peek is open and the view says so (ViewConfig.sidePeek). */
	layout = $derived.by((): ViewKind => (this.view.kind === 'table' && this.peeking && !!this.opened && this.openAs === 'side' && peekShows(this.view) === 'list' ? 'list' : this.view.kind))
	/** Where the host shows an opened row (ViewHost's `rowIn`): the side pane, a modal over the view, or the app's own place ('app': the host draws no page). */
	rowIn = $state<'pane' | 'modal' | 'app'>('pane')
	/** ViewHost's `beside`: the app shows something beside the view (its own pane, with `rowIn="app"`), so a table keeps its column widths and scrolls sideways instead of narrowing them. */
	beside = $state(false)
	/** ViewHost's `triage` (flourish 109): J and K step in the list, and a deleted row hands the selection to the next. */
	triage = $state(false)
	/** ViewHost's `filterBar`: the toolbar's Filter and Sort show and hide a bar of filter and sort chips under it (`bar`); off, they open their panels. */
	filterBar = $state(true)
	/**
	 * Whether the filter bar shows: shut when a view opens; the toolbar's Filter and Sort buttons
	 * show and hide it once the view has filters or sorts (Notion's). Only with `filterBar`.
	 */
	bar = $state(false)
	/** A chip in the filter bar to open once it shows: `'sort'`, `'add'` (+ Filter's list) or an advanced filter's id. */
	barOpens = $state<string | null>(null)
	/** ViewHost's `scopeChip`: how the filter bar names the view's scope (ViewConfig.scope). Without a label there's no chip. */
	scopeChip = $state.raw<ScopeChip | null>(null)
	/** The app's own items for the row menu (ViewHost's `menu`), above Delete. */
	rowMenu = $state.raw<Snippet<[RowMenuFor]> | null>(null)
	/** Where rows dragged out of the view can land (ViewHost's `rowDrop`); nowhere when null. */
	rowDrop = $state.raw<RowDrop | null>(null)
	/** The app's own words for Delete and its toast (ViewHost's `deleteWords`); the kit's when null. */
	deleteWords = $state.raw<DeleteWords | null>(null)
	/** The app's own cover for cards (ViewHost's `cardCover`): drawn in a gallery's or board's cover box in place of the picture. */
	cardCover = $state.raw<Snippet<[CardCover]> | null>(null)
	/** Fade the clipped ends of the List, the Board's columns and the Gallery (ViewHost's `edgeFade`). Off: on a wide surface a fade distracts more than it helps. */
	edgeFade = $state.raw<EdgeFade>(false)
	/** The app's own items for a property's header menu (ViewHost's `fieldMenu`). */
	fieldMenu = $state.raw<((field: Field) => FieldMenuItem[]) | null>(null)
	/** What the app puts in the toolbar's ⋯ menu (ViewHost's `exportCSV`, `importCSV` and `moreMenu`). */
	more = $state.raw<ViewMore>({})
	/** The app's formula editor (ViewHost's `formulaEditor`), in place of the kit's dialog. */
	formulaEditor = $state.raw<Snippet<[FormulaEditorFor]> | null>(null)
	/** A property just added from a table's "+" or Insert: its header opens its name, ready to type (as Notion and Sheets do). */
	naming = $state<string | null>(null)
	/**
	 * Brings a row into view, drawing it first when the layout leaves rows off the screen undrawn
	 * (design rule 86). The layout sets it; null while it draws every row. A promise when it scrolls
	 * first: it settles once the row is drawn.
	 */
	reveal: ((row: string) => void | Promise<void>) | null = null
	/**
	 * Where an arrow key goes from an item, as the layout draws it: the card below in a
	 * gallery, the next column on a board, the same weekday next week in a calendar month. The layout
	 * sets it; undefined (or null here) walks the rows in order, as a list does.
	 */
	arrow: ((from: string, key: Arrow) => string | undefined) | null = null
	/**
	 * Runs a row opening as a page or closing back into the view as one motion (ViewHost's row →
	 * page morph, flourish 5): `update` makes the change, maybe a frame later. Only for a row opened
	 * from nothing or closed, not for stepping between rows. Null: the change just happens.
	 */
	swapOpen: ((update: () => void, row: string, as: OpenAs, opening: boolean) => void) | null = null
	/** Bumps to ask the toolbar to focus the view's search (`focusSearch`). */
	searchAsked = $state(0)
	/** The view's link, with what it shows (ViewHost sets it when the view has an address); null without one. */
	linkOf: (() => string) | null = $state(null)
	/** Set to ask the Filter panel to open its list of properties for a new rule (`askFilter`, the F key). */
	filterAsked = $state(false)
	/** The row whose title is being typed in place (in a card or a list row). */
	renaming = $state<string | null>(null)
	/**
	 * A property being set in several rows at once (Edit property, a bulk bar button): which field,
	 * which rows, and the box its editor hangs from. Every layout draws the editor (BulkEditor).
	 * `quiet` leaves out the editor's "Sets Due in this row" note (a list row's placeholder: the row is plain).
	 */
	setting = $state<{ field: string; rows: string[]; at: DOMRect; quiet?: boolean } | null>(null)

	/** Parents whose sub-items show, when the view nests them (ViewConfig.subitems). Not saved with the view, as in Notion. */
	openRows = new SvelteSet<string>()
	/** Shows or hides a parent row's sub-items. */
	toggleOpen(id: string) {
		if (!this.openRows.delete(id)) this.openRows.add(id)
	}
	/** What the view asks for right now, before it holds its group order still (`result`). */
	fresh = $derived.by(() => (isPaged(this.source) ? (this.arranges ? this.#arrangedResult() : this.#pagedResult()) : runQuery(this.source, this.view, { open: (row) => this.openRows.has(row), loaded: (group, subgroup) => (this.#loaded.for !== this.arrangement ? 0 : subgroup === undefined ? (this.#loaded.by[group ?? ''] ?? 0) : (this.#loaded.sub[subgroup]?.[group ?? ''] ?? 0)) })))
	/**
	 * A server-paged source's rows (sources/paged): the source runs the query, so the view hands it
	 * its sorts, filter and search and shows the rows it holds, in its order. No groups, hidden rows
	 * or load limit: each needs every row.
	 */
	#pagedResult(): QueryResult {
		const s = this.source
		if (!isPaged(s)) return { rows: [], groups: null, filteredOut: 0, hidden: 0 }
		if (arranging(s)) untrack(() => s.unarrange())
		s.ask(pageQueryOf(this.view, s.fields, s.supports, s.kinds))
		return { rows: s.rows, groups: null, filteredOut: 0, hidden: 0 }
	}
	/**
	 * Whether the view is arranged by its source (`supports.group`): grouped, or in a layout other
	 * than a flat table or list. The source then answers the groups with their counts, each group's
	 * first rows (Load more asks for more) and the calculations; a flat table or list stays
	 * positional, scrolling through every row.
	 */
	arranges = $derived.by(() => {
		const s = this.source
		if (!arranging(s)) return false
		const k = this.view.kind
		if (k !== 'table' && k !== 'list') return true
		return !!this.view.group && s.fields.some((f) => f.id === this.view.group!.field)
	})
	/**
	 * Whether the view works from a count and the rows held, drawing stand-ins for the rest: a flat
	 * table or list over a paged or query source, or over a source still filling in parts (`fills`).
	 */
	get positional(): boolean {
		return (isPositional(this.source) && !this.arranges) || this.fills
	}
	/**
	 * Rows are still coming in parts (DataSource `loading`): what the view shows, its counts and its
	 * calculations are so far, and the view says so.
	 */
	get filling(): boolean {
		return isFilling(this.source)
	}
	/**
	 * Whether the view draws its rows by place (`positional`), worked out only for those on the
	 * screen: a table or list over a source filling in parts, or whose rows last came that way (core/columns
	 * `isGrown`). Flat, stand-ins follow the rows for those still coming; grouped, each group's
	 * heading and rows are placed from the groups (parts/grouped-order). Not with Load more or
	 * sub-items, which place rows neither can stand for. Once every row is in it stays this way until
	 * the rows change otherwise (a delete), whether or not the view was open as they came: going
	 * over to a list of every row would cost the whole load at once, as the last part came.
	 */
	fills = $derived.by(() => {
		if (this.view.kind !== 'table' && this.view.kind !== 'list') return false
		if (!this.filling && !isGrown(this.source.rows)) return false
		const r = this.result
		return !r.more && !r.depth && !r.subgroups && !r.groups?.some((g) => g.more)
	})
	/**
	 * How many stand-ins follow the rows while they fill: the rows still to come, when the source
	 * says how many and nothing narrows the view (a filter, scope or search can't say how many of
	 * the rows to come it would let in). Grouped, none: which group a row still to come falls in isn't known.
	 */
	toCome = $derived.by(() => {
		if (!this.fills || !this.filling || this.result.groups) return 0
		const v = this.view
		return v.search.trim() || filterCount(v, this.source.fields, this.source.kinds) || v.scope?.length ? 0 : rowsToCome(this.source)
	})
	/** The days a calendar shows (its first and last), which a source that arranges is asked for: the calendar sets it. */
	dateSpan = $state<[string, string] | null>(null)
	/** The rows Load more adds at a time: the view's load limit, or over a source that arranges its own first count. */
	get #step(): number {
		const n = Math.floor(this.view.loadLimit ?? 0)
		return n > 0 ? n : this.arranges ? ARRANGE_LIMIT[this.view.kind] : 0
	}
	/** The view's calculations as its source asks for them (a table's; a board's and others' have none). */
	#summaryList = $derived.by(() => (this.view.kind === 'table' ? Object.entries(this.view.summaries ?? {}).map(([field, kind]) => ({ field, kind })) : []))
	/**
	 * A source that arranges (`arranges`): the view's query, grouping, how many rows of each group
	 * to hold (its load limit plus what Load more added; none of a folded group's) and its
	 * calculations go to the source; its answer becomes the result, each group with its count and
	 * Load more while it holds fewer. A calendar asks only for the days it shows. A row edited here
	 * and not yet arranged again (an edit waiting to sync) shows in the group its value puts it in.
	 */
	#arrangedResult(): QueryResult {
		const s = this.source
		if (!arranging(s)) return { rows: [], groups: null, filteredOut: 0, hidden: 0 }
		const v = this.view
		const fields = s.fields
		const { query: q, group } = queryOfView(v, fields, s.supports, s.kinds)
		let query = q
		if (v.kind === 'calendar') {
			const cal = calendarOf(v, fields)
			const span = this.dateSpan
			if (cal.field && span) {
				const id = cal.field.id
				const before = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + 1)).toISOString().slice(0, 10)
				const after = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) - 1)).toISOString().slice(0, 10)
				const within: FilterItem[] = [{ id: 'cal-start', match: 'all', rules: [{ id: 'cs-a', field: id, op: 'after', value: after(span[0]) }, { id: 'cs-b', field: id, op: 'before', value: before(span[1]) }] }]
				// A row that starts before the days shown and ends in them.
				if (cal.end) within.push({ id: 'cal-end', match: 'all', rules: [{ id: 'ce-a', field: id, op: 'before', value: span[0] }, { id: 'ce-b', field: cal.end.id, op: 'after', value: after(span[0]) }] })
				within.push({ id: 'cal-none', field: id, op: 'empty' })
				const own: FilterItem[] = query.match === 'any' && query.filters.length > 1 ? [{ id: 'view', match: 'any', rules: query.filters }] : query.filters
				// By its date first: the days shown, then the undated rows, so the limit cuts undated ones.
				query = { ...query, match: 'all', filters: [...own, { id: 'cal', match: 'any', rules: within }], sorts: [{ field: id, dir: 'asc' }, ...query.sorts.filter((x) => x.field !== id)] }
			}
		}
		const limit = Math.floor(v.loadLimit ?? 0) > 0 && v.kind !== 'calendar' && v.kind !== 'graph' ? Math.floor(v.loadLimit!) : ARRANGE_LIMIT[v.kind]
		const loaded = this.#loaded.for === this.arrangement ? this.#loaded.by : {}
		const limits: Record<string, number> = {}
		for (const [k, n] of Object.entries(loaded)) if (n > 0) limits[k] = limit + n
		const skip = group ? (v.group?.collapsed ?? []) : []
		const summaries = this.#summaryList
		untrack(() => s.arrange({ query, group, limit, ...(Object.keys(limits).length ? { limits } : {}), ...(skip.length ? { skip: [...skip] } : {}), ...(summaries.length ? { summaries } : {}) }))
		const a = s.arranged
		if (!a) return { rows: [], groups: group ? [] : null, filteredOut: 0, hidden: 0 }
		if (!group || !a.groups) {
			const rows = a.rows[''] ?? []
			return { rows, groups: null, filteredOut: 0, hidden: 0, ...(a.total > rows.length && v.kind !== 'calendar' && v.kind !== 'graph' ? { more: a.total - rows.length } : {}) }
		}
		const folded = new Set(v.group?.collapsed ?? [])
		const groups = a.groups.map((h) => ({ key: h.key, label: h.label, ...(h.hue ? { hue: h.hue } : {}), rows: [...(a.rows[h.key] ?? [])], collapsed: folded.has(h.key), total: h.count }))
		// Rows whose value (an edit here, waiting) puts them in another group than the answer's: moved there.
		const gf = groupField(fields.find((f) => f.id === group.field), group)
		if (gf) {
			const byKey = new Map(groups.map((g) => [g.key, g]))
			const moves: [string, string[]][] = []
			for (const g of groups)
				g.rows = g.rows.filter((id) => {
					const keys = groupKeysOf(this.source.cell(id, gf.id).value, gf, s.kinds)
					if (keys.includes(g.key)) return true
					moves.push([id, keys])
					g.total = Math.max(0, g.total - 1)
					return false
				})
			for (const [id, keys] of moves)
				for (const k of keys) {
					const to = byKey.get(k)
					if (!to || to.rows.includes(id)) continue
					to.rows.unshift(id)
					to.total++
				}
		}
		const out = groups.map((g) => ({ ...g, ...(!g.collapsed && g.total > g.rows.length ? { more: g.total - g.rows.length } : {}) }))
		const rows = out.flatMap((g) => g.rows)
		return { rows, groups: out, filteredOut: 0, hidden: 0 }
	}
	/** Whether the view can group (and its Group settings show): always, but over a paged source only when it groups itself. */
	get canGroup(): boolean {
		const s = this.source
		return !isPaged(s) || arranging(s)
	}
	/** Whether a table shows its calculations row: always, but over a paged source only when it calculates. */
	get canCalculate(): boolean {
		const s = this.source
		return !isPaged(s) || arranging(s)
	}
	/** A column's calculation as its row shows it: worked out here over every row, or over a source that arranges, the source's answer ('' until it comes). */
	summaryOf(field: Field, kind: string): string {
		const s = this.source
		// A row shows once without groups; in groups (a multi-choice's) it can show in several, and counts once.
		if (!isPaged(s)) return summarizeRows(s, this.result.groups ? eachRowOnce({ ...this.result, groups: this.result.groups }) : allRows(this.result), field, kind)
		if (!arranging(s)) return ''
		const key = `${field.id}:${kind}`
		if (this.arranges) return s.arranged?.summaries[key] ?? ''
		const { query } = queryOfView(this.view, s.fields, s.supports, s.kinds)
		return s.summarize(query, this.#summaryList)?.[key] ?? ''
	}
	/** Whether a source that arranges hasn't answered the view's arrangement yet (the first time: an answer before stays on screen). */
	get arranging(): boolean {
		const s = this.source
		return this.arranges && arranging(s) && !s.arranged
	}
	/**
	 * Whether the source is server-paged (sources/paged): it holds a window of rows, so what needs
	 * every row (grouping, calculations, the card layouts, a CSV of the view) is off, and `pagedOff`
	 * says why.
	 */
	get paged(): boolean {
		return isPaged(this.source)
	}
	/** Whether Sort offers a field: any but a picture, and over a paged source only what its server sorts. */
	canSortBy(f: Field): boolean {
		if (f.type === 'image') return false
		const s = this.source
		return !isPaged(s) || (s.supports.sort?.(f) ?? true)
	}
	/** Whether Filter offers a field: any (a picture by is empty and is not empty), and over a paged source only one its server filters by some test. */
	canFilterBy(f: Field): boolean {
		const s = this.source
		const can = isPaged(s) ? s.supports.filter : undefined
		return !can || this.typeOf(f).ops.some((o) => can(f, o.id))
	}
	/** Whether the view can show its rows in a layout: any, but a paged source only in a table or a list (core/paged's PAGED_LAYOUTS). */
	canShowAs(kind: ViewKind): boolean {
		const s = this.source
		return !isPaged(s) || arranging(s) || (PAGED_LAYOUTS as readonly string[]).includes(kind)
	}
	/** Whether the view searches: always, but over a paged source only when its server does. */
	get canSearch(): boolean {
		const s = this.source
		return !isPaged(s) || s.supports.search !== false
	}
	/** Whether a row is a stand-in: one a positional source hasn't fetched yet, or one still to come to a source filling in parts. */
	isPending(id: string): boolean {
		return isPendingRow(id)
	}
	/**
	 * The rows Load more has added past the view's load limit (ViewConfig.loadLimit), for each group
	 * (by its key; '' in a view without groups), under the arrangement they were loaded in: once the
	 * filter, sort, group or search changes, the view starts from its limit again. `sub`: the same for
	 * a board's sub-groups, by sub-group key, then group key.
	 */
	#loaded = $state.raw<{
		for: string
		by: Record<string, number>
		sub: Record<string, Record<string, number>>
	}>({ for: '', by: {}, sub: {} })
	/**
	 * Load more: shows the load limit's number of rows more, in one group (by its key) or, in a view
	 * without groups, in the view; on a board with sub-groups, in that group's part of one sub-group.
	 */
	loadMore(group?: string, subgroup?: string) {
		const size = this.#step
		if (!(size > 0)) return
		const now = this.arrangement
		const was: {
			by: Record<string, number>
			sub: Record<string, Record<string, number>>
		} = this.#loaded.for === now ? this.#loaded : { by: {}, sub: {} }
		const key = group ?? ''
		const by = subgroup === undefined ? was.by : (was.sub[subgroup] ?? {})
		const next = { ...by, [key]: (by[key] ?? 0) + size }
		this.#loaded = subgroup === undefined ? { for: now, by: next, sub: was.sub } : { for: now, by: was.by, sub: { ...was.sub, [subgroup]: next } }
	}
	/**
	 * What the view shows. Groups ordered by something their rows can change (a count, a summary)
	 * hold still while you work: an edit that would move a group leaves it where it is
	 * (`groupsStale`, the "Re-sort" toast) until you re-sort or change the view (its order, filters,
	 * search, or open another view and come back).
	 */
	result = $derived.by(() => {
		const r = this.#holdEdited(this.#grouped)
		// The same rows as before (a search key that keeps every row): the same result, so nothing
		// worked out from it over every row (the table's places, the totals) is worked out again.
		const was = this.#shown
		if (was && sameResult(was, r)) return was
		return (this.#shown = r)
	})
	/** What `result` last gave. */
	#shown: QueryResult | null = null
	/** `fresh` with its groups held in order (`result`, before rows being edited are held). */
	#grouped = $derived.by(() => {
		const fresh = this.fresh
		const resorts = this.#resorts
		if (!fresh.groups || !orderMoves(this.view.group?.order)) {
			this.#settled = null
			return fresh
		}
		// What the view asks for is its arrangement (sorts, filters, search, grouping and its order),
		// not its look or a folded group: reading only that, a column's width or a folded group
		// neither re-sorts the groups nor wakes this (the whole view as JSON did both).
		const sig = `${resorts}:${this.view.id}:${this.arrangement}`
		if (this.#settled?.sig !== sig) {
			this.#settled = { sig, keys: fresh.groups.map((g) => g.key) }
			return fresh
		}
		return holdGroupOrder(fresh, this.#settled.keys)
	})
	#settled: { sig: string; keys: string[] } | null = null
	#resorts = $state(0)
	/** Whether the groups shown are out of the view's order because rows changed while it held still. */
	groupsStale = $derived(!!this.#grouped.groups && !!this.fresh.groups && this.#grouped.groups.some((g, i) => g.key !== this.fresh.groups?.[i]?.key))

	/**
	 * ViewHost's `holdRows` (off by default): a row being edited keeps its place. While its
	 * value is typed into or its editor or menu is open, a view sorted, filtered or grouped by what's
	 * changing neither moves the row nor drops it; once the edit is done (the change kept and its
	 * editor shut, or a text field such as the title left) the sort and filter apply again.
	 */
	holdRows = $state(false)
	/**
	 * ViewHost's `viewSettings` (on by default): the toolbar offers the view's settings, the Settings
	 * button (Layout, Properties, Group) and Filter and Sort. Off for an app that sets the view up in
	 * code and doesn't let people change it; the view's search, ⋯ and New stay.
	 */
	viewSettings = $state(true)
	/** Focus is in a field of the open row's page (its title, a property's editor, its text), or a menu opened from one: set by watchPageEdits. */
	pageEditing = $state(false)
	/**
	 * The rows being edited, which `holdRows` keeps in place: a table's value being typed into, a title
	 * typed in place, the rows a bulk edit is setting, and the open row while its page is being edited.
	 */
	editingRows = $derived.by((): ReadonlySet<string> => {
		if (!this.holdRows) return NONE
		const ids = new Set<string>()
		if (this.sel.editing) ids.add(this.sel.editing.row)
		if (this.renaming) ids.add(this.renaming)
		if (this.setting) for (const r of this.setting.rows) ids.add(r)
		if (this.pageEditing && this.opened) ids.add(this.opened)
		return ids.size ? ids : NONE
	})
	/** What the view showed when the rows held now began their edits, under the arrangement it was in. */
	#held: { key: string; for: string; was: QueryResult } | null = null
	/** What `result` last gave (and under which arrangement): where the rows were when an edit begins. */
	#last: { for: string; r: QueryResult } | null = null
	#holdEdited(r: QueryResult): QueryResult {
		const rows = this.editingRows
		if (!rows.size) {
			this.#held = null
			this.#last = this.holdRows ? { for: this.arrangement, r } : null
			return r
		}
		const now = this.arrangement
		const key = [...rows].sort().join('\u0000')
		const prev = this.#held
		let was: QueryResult
		if (prev && prev.for === now && prev.key === key) was = prev.was
		// An edit began (or another row's did, or one ended): every row being edited stays where it was
		// last shown, even when its first change came in the same moment. Changing the sort, filter or
		// grouping is never held: the edit starts again from it.
		else was = this.#last?.for === now ? this.#last.r : r
		this.#held = { key, for: now, was }
		const out = pinRows(r, was, rows)
		this.#last = { for: now, r: out }
		return out
	}
	/** Puts the groups back in the view's order (the toast's Re-sort). */
	resortGroups() {
		this.#resorts++
	}
	/**
	 * What decides which rows show and in what order: sorts, filters, search, grouping, hidden rows
	 * and Re-sort. It changes when the rows are rearranged, not when a row's values or the view's
	 * look change, nor when a group folds.
	 */
	arrangement = $derived.by(() => `${this.#ordered}\u0000${this.view.search}`)
	/** The arrangement but its search: what the layouts slide their items for (flourish 8). */
	#ordered = $derived.by(() => {
		const v = this.view
		const g = v.group
		// A board's sub-groups rearrange its cards too; unset, the arrangement reads as it did.
		const sub = v.subgroup && v.kind === 'board' ? [[v.subgroup.field, v.subgroup.order, v.subgroup.hideEmpty, v.subgroup.keepEmpty]] : []
		return JSON.stringify([v.sorts, v.filters, v.match, g && [g.field, g.order, g.hideEmpty, g.keepEmpty, g.hidden], v.hiddenRows, v.showHidden, this.#resorts, v.scope, v.quickFilters, v.page, ...sub])
	})
	/**
	 * When the layouts slide their items (flourish 8): the view's arrangement, and a row being let go
	 * after its edit (`holdRows`), so it slides to its new place rather than jumping. Not its search:
	 * each key typed shows its rows at once, as a search does in Notion and Finder, since rows sliding
	 * at every key pass over each other.
	 */
	motion = $derived(`${this.#ordered}\u0000${this.editingRows.size ? 1 : 0}`)
	/**
	 * The rows in order, leaving out collapsed groups. Over a positional source (a paged or query
	 * source: DataSource's `total`, `rowAt`, `positionOf`) only the rows it holds: `order` is then
	 * every row of the query, by position.
	 */
	rows = $derived.by(() => visibleRows(this.result))
	/**
	 * The rows in order as the selection, the keys and a row's page (its "3 of 40") walk them: `rows`
	 * itself, or over a positional source every row of the query (`total` long, stand-ins where it
	 * holds none), without an array that long.
	 */
	order = $derived.by((): RowOrder => {
		const s = this.source
		if (this.fills) return comingOrder(this.rows, this.toCome)
		if (!this.positional || !isPositional(s)) return this.rows
		// Reading the result hands the source the view's query (#pagedResult), as reading `rows` does.
		void this.result
		return (this.#positional ??= positionalOrder(s))
	})
	#positional: RowOrder | null = null
	/** How many rows the view walks: `order`'s length (a positional source's whole query). */
	get rowCount(): number {
		return this.order.length
	}
	/** Where a row is in `order`, -1 when it's not there (or not held). */
	position(id: string): number {
		return this.order.indexOf(id)
	}
	/** The view's own shown properties: what its table draws, copies and exports, whatever layout is drawn on top. */
	fields = $derived.by(() => shownFields(this.view, this.source.fields))
	fieldIds = $derived(this.fields.map((f) => f.id))
	/** The properties the List layout draws: the view's own, or the side peek list's while it shows (ViewConfig.sidePeek). */
	listFields = $derived.by(() => (this.layout === this.view.kind ? this.fields : shownFields(peekListView(this.view, this.source.fields), this.source.fields)))
	primary = $derived.by(() => primaryField(this.source))
	sel: Selection

	/**
	 * Whether a row is drawn as selected (the layouts' selected fill). It is when it's selected,
	 * except the open row selected on its own: the arrows moving the open page along, a right-click
	 * on it, Next on its page. That one is drawn as the open row, as it is after a click opens it, so
	 * the open row has one fill however it was opened; the selected fill stacked on it read far too
	 * strong in dark themes (groups9). It is still selected (aria-selected, the keys, the actions).
	 */
	showsSelected(id: string): boolean {
		return this.sel.isRow(id) && !(this.opened === id && this.sel.rows.length === 1)
	}

	/** The row the keys are on (ViewSelection's `cursor`). */
	get cursor(): string | null {
		const { sel } = this
		if (sel.focus && sel.size) return sel.focus.row
		if (sel.rows.length === 1) return sel.rows[0]
		if (!sel.rows.length) return this.opened
		return sel.rowAnchor && sel.isRow(sel.rowAnchor) ? sel.rowAnchor : (this.rows.find((r) => sel.isRow(r)) ?? null)
	}

	/** What's selected, for the app's actions (ViewHost's `selection()`). */
	selection = $derived.by((): ViewSelection => {
		const picked = new Set(this.sel.rows)
		const rows = picked.size ? this.rows.filter((r) => picked.has(r)) : []
		const cursor = this.cursor
		const targets = rows.length ? rows : this.sel.size ? this.sel.block.rows : cursor ? [cursor] : []
		return { rows, cursor, targets }
	})

	source: DataSource

	/**
	 * Nothing in the view changes the data (ViewHost's `readOnly`): no editing values, titles or
	 * pages, no adding, deleting or moving rows, no adding, changing or deleting properties, no undo.
	 * Sorting, filtering, grouping, search, the layout and its settings still work. Fixed for the model.
	 */
	readonly readOnly: boolean
	/** The table's row numbers in its gutter (ViewHost's `rowNumbers`). On unless the view is read-only. */
	rowNumbers = $state(true)
	/** The table's checkboxes to select rows in its gutter (ViewHost's `checkboxes`). On unless the view is read-only. */
	checkboxes = $state(true)
	/**
	 * How a row opens from the view (ViewHost's `open`): `button`, its Open button and a click on an
	 * item (a list's, a card's), ⌘↵ and the row menu; `row`, a click anywhere on a table's row too,
	 * and ↵; false, it doesn't open from the view at all.
	 */
	opens = $state<'button' | 'row' | false>('button')
	/** A click on a value in a list row or on a card edits it there (ViewHost's `clickToEdit`). */
	clickToEdit = $state(true)
	/**
	 * A row page's text (ViewHost's `pageText`): `edit`, the page editor; `read`, the row's text
	 * shown but not changed, with no "Write, or type / for blocks" line and nothing at all when the
	 * row has none. A read-only view's is always `read`.
	 */
	pageText = $state<'edit' | 'read'>('edit')
	/** Whether a row's page text can't be changed here: the view is read-only, or its `pageText` is `read`. */
	get textLocked(): boolean {
		return this.readOnly || this.pageText === 'read'
	}

	constructor(
		source: DataSource,
		public view: ViewConfig,
		options: { readOnly?: boolean } = {},
	) {
		this.readOnly = !!options.readOnly
		this.source = asViewed(tracked(source), this.readOnly, source)
		this.sel = new Selection(
			() => this.order,
			() => this.fieldIds,
			() => this.rows,
			() => this.arrangement,
		)
		// The source often outlives the view (an app keeps its data for the session and mounts views
		// over it as the user moves about), so the source's listener must not hold the model: it would
		// keep every model ever made, and through `host` the whole unmounted view, for as long as the
		// source lives. The listener holds it weakly and takes itself off the source once the model is
		// collected. Until then it works as before, so a delete toast that outlives its view (it holds the
		// model through its Undo) still goes when a newer change makes its Undo wrong.
		// On the source itself, not the tracked one: a read through that would tie whatever builds this
		// view model (ViewHost's $derived) to every change, and rebuild it, selection and all, on each edit.
		const stop = ViewModel.#listen(source, new WeakRef(this))
		if (stop) {
			this.#stop = stop
			collected.register(this, new WeakRef(stop), this)
		}
	}

	/**
	 * The source's listener for a model it reaches only through a WeakRef; it takes itself off once
	 * the model is gone. Static, and nothing here is made in the constructor, on purpose: closures
	 * made in one call share its scope, and the constructor's hold `this`, so a listener (or a
	 * callback handed to it) made there would hold the model after all.
	 */
	static #listen(source: DataSource, self: WeakRef<ViewModel>): (() => void) | undefined {
		const stop = source.subscribe?.((change) => {
			const vm = self.deref()
			if (vm) vm.#changed(change)
			else stop?.()
		})
		return stop
	}

	#stop: (() => void) | null = null
	/**
	 * Stops listening to the source at once, for a model that's done with. Optional: a dropped model
	 * is taken off its source when it's garbage collected. After it, the model no longer counts the
	 * source's changes (its undo order, and dropping a toast a newer change made stale). Safe to call twice.
	 */
	dispose() {
		this.#stop?.()
		this.#stop = null
		collected.unregister(this)
	}

	#retired = false
	/**
	 * The view is done with this model (ViewHost replaced it or went): it stops listening to
	 * the source now, or, while its delete toast is up, once a newer change takes that toast away (its
	 * Undo needs to hear that change). Without it the model listens until it's garbage collected.
	 */
	retire() {
		this.#retired = true
		// With a trash the toast brings the rows back from there, and needs to hear nothing.
		if (this.source.restoreRows) this.#removed = null
		if (!this.#deleteToast || !this.#removed) this.dispose()
	}

	/**
	 * The source changed. A change that isn't an undo or redo from here is a new step: it ends what
	 * redo could bring back, and a note about something earlier goes (a change that says its own sets it again).
	 */
	#changed(change: SourceChange) {
		if (change.outside) return
		if (this.#replaying) return
		// Not a step (a page's text): undo still goes back to the change before it.
		if (change.step === 'none') return
		// An undo or redo from elsewhere (another view of the source, or a step linked to one in
		// another source, transactAll) moves along the history; anything else is a new step.
		if (change.step === 'undo') this.#srcSteps = Math.max(0, this.#srcSteps - 1)
		else if (change.step === 'redo') this.#srcSteps++
		else {
			this.#srcSteps++
			this.#viewRedo = []
			this.#undoReg?.used()
		}
		// A newer change: the delete toast's Undo would no longer undo the delete, so it goes, unless
		// the source has a trash to bring the rows back from (`#undelete`).
		if (!this.source.restoreRows) this.#dropDeleteToast()
		if (this.#retired) return this.dispose()
		if (!this.#saying) {
			this.note = ''
			this.#dropNoteToast()
		}
	}

	// --- History: the source's undo steps, and the view's own (hiding rows) between them.

	/** How many source steps there are now (counting changes, less undone ones), to place the view's steps among them. */
	#srcSteps = 0
	#replaying = false
	/** The last delete: after how many source steps, and which rows. */
	#removed: { at: number; ids: string[] } | null = null
	#viewUndo: ViewStep[] = []
	#viewRedo: ViewStep[] = []
	/** Bumps when the view's history changes, so canUndo and canRedo update. */
	#ticks = $state(0)

	get canUndo() {
		void this.#ticks
		return !!this.source.canUndo || this.#viewUndo.length > 0
	}
	get canRedo() {
		void this.#ticks
		return !!this.source.canRedo || this.#viewRedo.length > 0
	}

	/** Records a change to the view itself (not the data) as an undo step. */
	#viewStep(step: Omit<ViewStep, 'at'>) {
		this.#viewUndo = [...this.#viewUndo.slice(-50), { ...step, at: this.#srcSteps }]
		this.#viewRedo = []
		this.#ticks++
		this.#undoReg?.used()
	}

	/**
	 * Runs a change to the data that changes the view too, as one undo step: `back` and `again` put
	 * the view's part back and do it again.
	 */
	#bothSteps(change: () => void, back: () => void, again: () => void) {
		const from = this.#srcSteps
		change()
		again()
		const n = this.#srcSteps - from
		const s = this.source
		this.#viewStep({
			undo: () => {
				for (let i = 0; i < n && s.undo && s.canUndo; i++) {
					this.#replay(() => s.undo!())
					this.#srcSteps = Math.max(0, this.#srcSteps - 1)
				}
				back()
			},
			redo: () => {
				for (let i = 0; i < n && s.redo && s.canRedo; i++) {
					this.#replay(() => s.redo!())
					this.#srcSteps++
				}
				again()
			},
		})
	}

	#undoReg: UndoRegistration | null = null
	/**
	 * Makes this view one of the app's undo router surfaces (undo-router.ts), so ⌘Z with focus
	 * outside the view (the sidebar, the page) undoes its last change, and one key press never
	 * undoes twice: the router is the one owner of ⌘Z, and the view's own keys, its toast's Undo
	 * and the router all reach the same `undo()`. ViewHost calls it; returns the unregister.
	 */
	joinUndo(): () => void {
		const reg = registerUndo({
			label: 'View',
			root: () => this.host ?? this.root,
			canUndo: () => this.canUndo,
			canRedo: () => this.canRedo,
			undo: () => this.undo(),
			redo: () => this.redo(),
		})
		this.#undoReg = reg
		return () => {
			reg.unregister()
			if (this.#undoReg === reg) this.#undoReg = null
		}
	}

	/** Moves a graph view's card to `at` (null: back to its automatic place), as one undo step. */
	moveNode(id: string, at: { x: number; y: number } | null) {
		const was = this.view.graph?.positions?.[id] ?? null
		const put = (p: { x: number; y: number } | null) => {
			const positions = { ...(this.view.graph?.positions ?? {}) }
			if (p) positions[id] = p
			else delete positions[id]
			this.view.graph = { ...(this.view.graph ?? {}), positions }
		}
		put(at)
		this.#viewStep({ undo: () => put(was), redo: () => put(at) })
	}
	/** Puts every card of a graph view back in its automatic place (Layout settings → Tidy up), as one undo step. */
	tidyGraph() {
		const was = { ...(this.view.graph?.positions ?? {}) }
		if (!Object.keys(was).length) return
		const put = (positions: Record<string, { x: number; y: number }>) => (this.view.graph = { ...(this.view.graph ?? {}), positions })
		put({})
		this.#viewStep({ undo: () => put(was), redo: () => put({}) })
		this.#say('Tidied up')
	}

	/** Hides rows from the view (they stay in the data) as one undo step. */
	hide(ids: string[]) {
		const was = [...this.view.hiddenRows]
		const shown = this.view.showHidden
		hideRows(this.view, ids)
		const now = [...this.view.hiddenRows]
		this.#viewStep({
			undo: () => ((this.view.hiddenRows = was), (this.view.showHidden = shown)),
			redo: () => (this.view.hiddenRows = now),
		})
		this.sel.clear()
		this.#say(`Hid ${this.said(ids.length)}`)
		this.refocus()
	}
	unhide(ids: string[]) {
		const was = [...this.view.hiddenRows]
		const shown = this.view.showHidden
		unhideRows(this.view, ids)
		const now = [...this.view.hiddenRows]
		const nowShown = this.view.showHidden
		this.#viewStep({
			undo: () => ((this.view.hiddenRows = was), (this.view.showHidden = shown)),
			redo: () => ((this.view.hiddenRows = now), (this.view.showHidden = nowShown)),
		})
		this.#say(`Showed ${this.said(ids.length)} again`)
		this.refocus()
	}

	/**
	 * Puts focus back in the view after a menu or the bulk bar acted, once the menu has closed:
	 * only when it fell to the page (the row it was on went away, the bar closed), so ⌘Z and the
	 * keys keep working without a click back into the view.
	 */
	refocus() {
		setTimeout(() => {
			const root = this.root
			if (!root?.isConnected) return
			const at = document.activeElement
			const lost = !at || at === document.body || !at.isConnected || !!at.closest('[data-testid="bulk-bar"]')
			if (lost) root.focus({ preventScroll: true })
		})
	}

	/** Keeps the view in line with the source's fields and the selection with what shows. Call from an effect. */
	sync() {
		syncFields(this.view, this.source.fields)
		this.sel.prune()
	}

	field = (id: string): Field | undefined => fieldById(this.source, id)
	/** The source's field kinds (DataSource.kinds), if the app gave it any. */
	get kinds() {
		return this.source.kinds
	}
	/** A field's kind, with its cell and editor, when the source's registry knows it. */
	kind = (f: { kind?: string }): FieldKind | undefined => kindOf(this.source.kinds, f)
	/** What the item that opens a field's formula editor is called: its kind's `formulaLabel`, else "Edit formula". */
	formulaLabel = (f: Field) => this.kind(f)?.formulaLabel ?? 'Edit formula'
	/** What a field's values mean here: its stored type's definition with its kind's parts over it. */
	typeOf = (f: Field) => typeOf(f, this.source.kinds)
	/**
	 * Values aligned to the end of their column: a Number's, a kind's that says so, and a formula's
	 * when it gives numbers (its first values say, for a property that isn't a Number).
	 */
	endAligned = (f: Field): boolean => {
		if (this.typeOf(f).align === 'end') return true
		if (f.formula === undefined) return false
		for (const id of this.rows.slice(0, 20)) {
			const v = this.cell(id, f.id).value
			if (!isEmpty(v)) return givesNumber(v, f)
		}
		return false
	}
	/** A value as one line of text, as its field's kind (or stored type) writes it. */
	format = (v: Value, f: Field) => formatValue(v, f, this.source.kinds)
	/** A field's icon: its kind's, else Σ for a calculated one, else its type's. */
	icon = (f: Field): IconName => fieldIcon(f, this.source.kinds)
	/** What the add menus and the header's Type submenu list: Parasol UI's types, then the app's addable kinds. */
	get addChoices(): AddChoice[] {
		const r = refResolver()
		const refs = (r?.linkable?.() ?? []).map((kind) => {
			const info = r?.kindInfo?.(kind)
			return { kind, label: info?.label ?? kind, icon: info?.icon }
		})
		return addChoices(this.source.kinds, { image: !!this.source.putImage, refs, stamps: !!this.source.stamps })
	}
	/**
	 * Adds a property of a type or of one of the app's kinds (an entry of `addChoices`) at `at`, else
	 * last: one undo step. A kind's field starts with what the kind says (`FieldKindSpec.field`) and
	 * is named for it. Returns the new field's id.
	 */
	addProperty(c: AddChoice, at?: number): string | undefined {
		const s = this.source
		if (!s.addField) return undefined
		const k = c.kind
		if (!k && !c.init) return s.addField(c.type, c.name, at)
		const init: Partial<Omit<Field, 'id' | 'type'>> = k ? { ...structuredClone(k.field ?? {}), kind: k.id } : structuredClone(c.init!)
		let id: string | undefined
		const run = () => {
			id = s.addField!(c.type, k?.label ?? c.name, at, init)
			// A source whose addField takes no `init` gets it in a second write, in the same step.
			const made = id ? fieldById(s, id) : undefined
			if (made && (k ? made.kind !== k.id : JSON.stringify(made.refKinds) !== JSON.stringify(init.refKinds))) s.updateField?.(id!, init)
		}
		if (s.transact) s.transact('Add property', run)
		else run()
		return id
	}
	/** Makes a property a type or one of the app's kinds (the header's Type submenu). A kind's own start values fill in what the field doesn't have yet. */
	setType(field: string, c: AddChoice) {
		const f = this.field(field)
		if (!f || !this.source.updateField) return
		const start = Object.fromEntries(Object.entries(structuredClone(c.kind?.field ?? {})).filter(([key]) => (f as Record<string, unknown>)[key] === undefined))
		// `kind` is only written when there is one to set or to take away, so a source with no kinds gets the patch it always did.
		const patch = {
			...start,
			type: c.type,
			...(c.init ? structuredClone(c.init) : {}),
			...(c.kind || f.kind !== undefined ? { kind: c.kind?.id } : {}),
		}
		this.#converting(field, () => this.source.updateField!(field, patch), (unfit, extra) => {
			const said = [unfit && `${plural(unfit, 'value')} didn’t fit`, extra && `${plural(extra, 'extra value')} removed`].filter(Boolean)
			if (said.length) this.tell(`Changed to ${c.label} · ${said.join(' · ')}`)
		})
	}
	/** Limits a relation to one page, or takes the limit off. To one, each row keeps its first, and a toast says how many others went. */
	setLimit(field: string, many: boolean) {
		const f = this.field(field)
		if (!f || !!f.many === many || !this.source.updateField) return
		this.#converting(field, () => this.source.updateField!(field, { many }), (_, extra) => {
			if (extra) this.tell(`Limited to 1 page · ${plural(extra, 'other')} removed`)
		})
	}
	/** Runs a change to a property that reads its values again, and says how many went: `unfit`, those now empty; `extra`, those left out of a list cut to one. */
	#converting(field: string, change: () => void, say: (unfit: number, extra: number) => void) {
		const s = this.source
		const size = (v: Value) => (isEmpty(v) ? 0 : Array.isArray(v) ? v.length : 1)
		const had = s.rows.flatMap((row) => {
			const n = size(s.cell(row, field).value)
			return n ? [[row, n] as const] : []
		})
		const listed = this.field(field)?.type
		change()
		const now = this.field(field)
		const one = (listed === 'multi' || listed === 'ref') && (now?.type === 'choice' || (now?.type === 'ref' && !now.many))
		let unfit = 0
		let extra = 0
		for (const [row, n] of had) {
			const left = size(s.cell(row, field).value)
			if (!left) unfit++
			else if (one && n > left) extra += n - left
		}
		say(unfit, extra)
	}
	/** ViewHost's `nouns`: the app's words for a row and a property; the kit's when null. */
	nouns = $state.raw<ViewNouns | null>(null)
	/** The words the view's menus, buttons and messages use (core/view's viewWords). */
	words = $derived.by(() => viewWords(this.view.kind, this.nouns))
	/** What one row is called here: the app's word, else a card on a board, a row in a table, an item elsewhere. */
	get noun() {
		return this.words.item
	}
	/** `n` rows in this layout's word: "a card", "3 items". */
	said = (n: number) => rowsSaid(this.view.kind, n, this.nouns)
	cell = (row: string, field: string) => this.source.cell(row, field)

	#saying = false
	#noteToast: string | null = null
	/**
	 * Says what a change did (design rule 97): in the app's toast, with Undo (or Redo after an undo),
	 * one toast per view that a newer note replaces; with no toaster, in the status bar. `offers: null`
	 * is a plain note with no button (Copied, Exported).
	 */
	tell(text: string, offers: 'undo' | 'redo' | null = 'undo', description?: string) {
		// The change it names reports to the source's listeners after this, in the same turn.
		this.#saying = true
		queueMicrotask(() => (this.#saying = false))
		if (!this.toaster) {
			this.note = description ? `${text}. ${description}` : text
			this.noteOffers = offers ?? 'undo'
			return
		}
		this.note = ''
		const action =
			offers === 'undo' && this.canUndo
				? { label: 'Undo', undo: true, onClick: () => this.undo() }
				: offers === 'redo' && this.canRedo
					? { label: 'Redo', redo: true, onClick: () => this.redo() }
					: undefined
		this.#dropNoteToast()
		this.#noteToast = this.toaster.show({
			status: action ? 'success' : 'info',
			title: text,
			description,
			action,
		})
	}
	#say(text: string, offers: 'undo' | 'redo' = 'undo', description?: string) {
		this.tell(text, offers, description)
	}
	#dropNoteToast() {
		if (this.#noteToast) this.toaster?.dismiss(this.#noteToast)
		this.#noteToast = null
	}

	/**
	 * Runs `change` once all it reads and writes is here. A source that holds part of a long query
	 * (DataSource.loadRows, loadValues) may lack rows of a range, or have a long list cut to what a
	 * cell draws: those are fetched first, so nothing is written from half a value or skipped without
	 * a word. `rows` may hold stand-ins for rows not loaded; `change` gets the rows themselves. With
	 * all of it here, as a source in memory always has, it runs at once. `whole`: fields whose
	 * values are read, not only written.
	 */
	held(rows: string[], whole: string[], change: (rows: string[]) => void) {
		const s = this.source
		const failed = () => this.tell('Couldn’t load all of these values, so nothing changed', null)
		const values = (rows: string[]) => {
			const wait = whole.length ? s.loadValues?.(rows.flatMap((row) => whole.map((field) => ({ row, field })))) : undefined
			if (wait) wait.then(() => change(rows), failed)
			else change(rows)
		}
		const at = rows.flatMap((r) => (isPendingRow(r) ? [pendingRowAt(r)] : []))
		if (!at.length) return values(rows)
		if (!s.loadRows) return this.tell(`Some of these ${this.words.rows} aren’t loaded yet, so nothing changed`, null)
		const from = at[0]
		const to = at.at(-1)! + 1
		if (to - from > MANY_ROWS) return this.tell(`That’s more than ${MANY_ROWS.toLocaleString()} ${this.words.rows}, so nothing changed. Select fewer ${this.words.rows}`, null)
		const query = this.#ordered
		const place = new Map(at.map((p) => [pendingRowId(p), p - from]))
		s.loadRows(from, to).then((got) => {
			const all = rows.map((r) => (place.has(r) ? got[place.get(r)!] : r))
			// The rows moved while these came: what was asked for isn't what's there now.
			if (query !== this.#ordered || got.length !== to - from || new Set(all).size !== rows.length) return this.tell(`These ${this.words.rows} changed while they loaded, so nothing was done. Try again`, null)
			values(all)
		}, failed)
	}

	/** The values an action works on: the range, else every shown value of the selected rows. */
	targets(): CellRef[] {
		if (this.sel.size) return this.sel.cells
		return this.sel.rows.flatMap((row) => this.fieldIds.map((field) => ({ row, field })))
	}

	/** `held` for a list of values: `change` gets them with their rows loaded. */
	#heldCells(cells: CellRef[], change: (cells: CellRef[]) => void) {
		const ids = [...new Set(cells.map((c) => c.row))]
		this.held(ids, [], (rows) => {
			const now = new Map(ids.map((id, i) => [id, rows[i]]))
			change(cells.map((c) => ({ row: now.get(c.row)!, field: c.field })))
		})
	}

	clear(cells = this.targets()) {
		// Nothing here can change (a read-only source or column): say so, rather than that nothing was typed.
		if (cells.length && !cells.some((c) => writable(this.source, c.field))) return this.tell(cells.length === 1 ? 'This value can’t be changed' : 'These values can’t be changed')
		this.#heldCells(cells, (cells) => {
			const n = clearCells(this.source, cells)
			this.#say(n ? `Cleared ${n === 1 ? 'a value' : `${n} values`}` : 'Nothing typed there to clear')
		})
	}

	blank(cells = this.targets()) {
		this.#heldCells(cells, (cells) => {
			blankCells(this.source, cells)
			this.#say('Left blank')
		})
	}

	/** What a copy takes: the range's rows and fields, else the selected rows' shown fields (with stand-ins for rows not loaded). */
	#copied(): { rows: string[]; fields: string[] } {
		if (this.sel.size) return this.sel.block
		// Every row the query matches is selected, though not all are held.
		const from = this.sel.all ? orderSlice(this.order, 0, this.order.length) : this.rows
		return { rows: from.filter((r) => isPendingRow(r) || this.sel.isRow(r)), fields: this.fieldIds }
	}

	/**
	 * The selection as text: a line per row, tabs between values. '' when part of it isn't loaded:
	 * the rest is fetched, and a note says to copy again (`copyTo` puts it on the clipboard itself).
	 */
	copy(): string {
		const { rows, fields } = this.#copied()
		let text: string | null = null
		let late = false
		this.held(rows, fields, (rows) => {
			if (late) this.tell('These values are loaded now. Copy again', null)
			else text = copyBlock(this.source, rows, fields)
		})
		late = true
		if (text === null && !this.note) this.tell('Some of these values are still loading', null)
		return text ?? ''
	}

	/**
	 * Copies the selection into a copy or cut event's `data`; with `cut`, then clears it. When part
	 * of it isn't loaded, that's fetched and put on the clipboard once it's here. Nothing is cleared
	 * that wasn't copied.
	 */
	copyTo(data: DataTransfer | null, cut = false) {
		const { rows, fields } = this.#copied()
		const cleared = (rows: string[]) => cut && this.clear(rows.flatMap((row) => fields.map((field) => ({ row, field }))))
		let late = false
		this.held(rows, fields, (rows) => {
			const text = copyBlock(this.source, rows, fields)
			// The stored values go along, for a paste into a view here: the text is what other apps get.
			const parts = { 'text/plain': text, [CELLS_TYPE]: copyCells(this.source, rows, fields) }
			if (!late && data) {
				for (const [type, part] of Object.entries(parts)) data.setData(type, part)
				return cleared(rows)
			}
			if (copyParts(parts)) return this.tell('Copied', null), cleared(rows)
			navigator.clipboard.writeText(text).then(
				() => (this.tell('Copied', null), cleared(rows)),
				() => this.tell(late ? 'These values are loaded now. Copy again' : 'Copy didn’t go through. Use the keyboard to copy instead', null),
			)
		})
		late = true
	}

	/** Pastes text at the selection. `stored`: what the clipboard holds under CELLS_TYPE, the values the text was copied with. */
	paste(text: string, stored?: string) {
		if (!text) return
		const cells = readCells(stored)
		const at = this.sel.size
			? this.sel.block
			: this.sel.rows.length
				? {
						rows: this.rows.filter((r) => this.sel.isRow(r)),
						fields: this.fieldIds.slice(0, 1),
					}
				: null
		if (!at) return
		if (!this.positional && !at.rows.some(isPendingRow)) return this.#pasteInto(text, at, this.rows, cells)
		// Counted by position, so a paste over rows not loaded goes into those, not the next loaded ones.
		const lines = parseTSV(text).length
		const top = this.order.indexOf(at.rows[0])
		this.held(orderSlice(this.order, top, top + Math.max(lines, at.rows.length)), [], (rows) => this.#pasteInto(text, { rows: rows.slice(0, at.rows.length), fields: at.fields }, rows, cells))
	}
	#pasteInto(text: string, at: { rows: string[]; fields: string[] }, rows: string[], cells: CopiedCells | null) {
		const s = this.source
		const order = { rows, fields: this.fieldIds }
		// More lines than rows below: rows are added for the rest, as Sheets and Notion do, in the
		// same undo step. Not in a grouped view, where a new row's group would be a guess.
		const lines = parseTSV(text).length
		const short = isBlock(text) ? order.rows.indexOf(at.rows[0]) + lines - order.rows.length : 0
		let done: Pasted
		if (short > 0 && s.addRow && s.transact && !this.result.groups && order.rows.length) {
			s.transact(`Paste ${lines} ${this.words.rows}`, () => {
				const after = s.rows.indexOf(order.rows.at(-1)!) + 1
				const added: string[] = []
				for (let k = 0; k < short; k++) {
					const id = s.addRow!(after + k)
					this.fillNew(id)
					added.push(id)
				}
				done = pasteBlock(s, text, at, { rows: [...order.rows, ...added], fields: order.fields }, cells)
			})
		} else done = pasteBlock(s, text, at, order, cells)
		// A block pasted at one value selects what it filled, as spreadsheets do.
		if (isBlock(text) && this.sel.size === 1 && this.sel.anchor) {
			const lines = parseTSV(text)
			const r = this.order.indexOf(this.sel.anchor.row)
			const c = this.fieldIds.indexOf(this.sel.anchor.field)
			const width = Math.max(...lines.map((l) => l.length))
			const end = {
				row: this.order.at(Math.min(this.order.length - 1, r + lines.length - 1))!,
				field: this.fieldIds[Math.min(this.fieldIds.length - 1, c + width - 1)],
			}
			this.sel.pick(end, true)
		}
		const { wrote, unfit, locked } = done!
		const rest = [unfit ? `${unfit} didn’t fit` : '', locked ? `${locked} can’t be changed` : ''].filter(Boolean)
		if (wrote) this.#say([`Pasted ${wrote === 1 ? 'a value' : plural(wrote, 'value')}`, ...rest].join(' · '))
		else this.tell(['Nothing pasted', ...rest].join(' · '), null)
	}

	/** The view as a CSV file: the rows that show, in order, with the fields that show. `safe: false` writes text a spreadsheet would read as a formula as it is. */
	exportCSV(options: CSVOptions = {}): string {
		return exportCSV(this.source, allRows(this.result), this.fieldIds, options)
	}

	/**
	 * Adds a CSV file's lines as rows, selects them and brings the first into view. The toast says
	 * how many came in, and below it what else happened: new properties and options, columns left
	 * out, and values that didn't fit and were left blank.
	 */
	importCSV(text: string) {
		const before = new Set(this.source.rows)
		const r = importCSV(this.source, text)
		if (!r.rows) return this.#say('Nothing to import: the file needs a line of column names and at least one row')
		const made = this.source.rows.filter((id) => !before.has(id))
		this.sel.rows = made
		this.sel.rowAnchor = made[0] ?? null
		// The layout draws the new rows on its next update; then the first one that shows scrolls in.
		void tick().then(() => {
			const first = made.find((id) => this.rows.includes(id))
			if (first) this.reveal?.(first)
		})
		this.#say(`Imported ${this.said(r.rows)}`, 'undo', importDetails(r))
		this.refocus()
	}

	fillDown() {
		const { rows, fields } = this.sel.block
		if (rows.length < 2) return
		this.held(rows, [], (rows) =>
			this.held(rows.slice(0, 1), fields, () => {
				const n = fillDown(this.source, rows, fields)
				if (n) this.#say(`Filled ${n === 1 ? 'a value' : `${n} values`} down`)
			}),
		)
	}

	/** Fills what a fill-handle drag added from the rows it began with (see `fillSeries`). */
	fillStretch(st: FillStretch) {
		this.held(st.from, st.fields, (from) =>
			this.held(st.into, [], (into) => {
				const n = fillSeries(this.source, from, into, st.fields, st.up)
				if (!n) return
				this.#filled = { at: this.#srcSteps, ...st, from, into }
				this.#say(`Filled ${n === 1 ? 'a value' : `${n} values`}`)
			}),
		)
	}
	/** The last fill-handle fill: after how many source steps, and its rows, so undo and redo put the range back. */
	#filled: ({ at: number } & FillStretch) | null = null
	/** Selects `rows` in `fields`, the anchor at the end a fill grew away from. */
	#selectFill(rows: string[], fields: string[], up: boolean) {
		const here = rows.filter((r) => this.rows.includes(r))
		if (!here.length || !fields.length) return
		const [a, b] = up ? [here.at(-1)!, here[0]] : [here[0], here.at(-1)!]
		this.sel.pick({ row: a, field: fields[0] })
		this.sel.pick({ row: b, field: fields.at(-1)! }, true)
	}

	/** The values an edit goes into: the range it started in, when that was more than one. */
	editTargets = $state<CellRef[] | null>(null)

	/** Whether a value in `field` can be typed into here. */
	canType(field: string) {
		const f = this.field(field)
		// A picture isn't typed, unless the field's kind brings an editor for it.
		return !!f && !f.readOnly && (f.type !== 'image' || !!this.kind(f)?.editor) && this.source.can.edit
	}

	startEdit(cell: CellRef, seed: string | null = null): void {
		if (!this.canType(cell.field)) return
		const f = this.field(cell.field)!
		// Keys typed while a long value is on its way are kept for its editor.
		const w = this.#opening
		if (w?.row === cell.row && w.field === cell.field) return void (w.seed = seed === null ? w.seed : (w.seed ?? '') + seed)
		const opening = (this.#opening = { ...cell, seed })
		let late = false
		this.held([cell.row], [cell.field], () => {
			if (this.#opening !== opening) return
			this.#opening = null
			if (late && !this.sel.isFocus(cell.row, cell.field)) return
			this.editTargets = this.sel.size > 1 && this.sel.inRange(cell.row, cell.field) ? this.sel.cells.filter((c) => this.field(c.field)?.type === f.type && this.field(c.field)?.kind === f.kind) : null
			this.sel.edit(cell, opening.seed)
		})
		late = true
		// Still waiting: the value it's for takes the selection, and picking another one drops the wait.
		if (this.#opening === opening && !this.sel.isFocus(cell.row, cell.field)) this.sel.pick(cell)
	}
	/** The value whose editor opens once all of it is here (`held`). */
	#opening: (CellRef & { seed: string | null }) | null = null

	/** Keeps what was typed (in every value the edit covers) and moves on. */
	commitEdit(text: string, move: 'down' | 'up' | 'right' | 'left' | 'new' | 'open' | null, cell: CellRef | null = this.sel.editing): void {
		const at = cell
		if (!at) return
		const f = this.field(at.field)
		// An editor that was closed from outside as it was typed in (the selection moved, the view
		// went): what was typed goes to its own value, and what's open now stays as it is.
		if (!this.sel.isEditing(at.row, at.field)) return void (f && text !== editText(this.source.cell(at.row, at.field).value, f, this.kinds) && this.setAll([at], text))
		const cells = this.editTargets ?? [at]
		const typed = cells.length > 1 && this.sel.seed !== null
		this.editTargets = null
		this.sel.stopEditing()
		this.keepNew(at.row)
		// Unchanged text doesn't write (so a formula value that was only looked at stays a formula, and
		// a range whose values differ isn't set to the first one's).
		if (typed || !f || text !== editText(this.source.cell(at.row, at.field).value, f, this.kinds)) this.setAll(cells, text)
		if (cells.length > 1) {
			// The range stays selected after typing into all of it.
			return
		}
		if (move === 'new' || move === 'open') this.afterTitle(at.row, move)
		else if (move === 'down') this.sel.move(1, 0)
		else if (move === 'up') this.sel.move(-1, 0)
		else if (move === 'right' || move === 'left') this.tabTo(at, move === 'right' ? 1 : -1)
	}

	/**
	 * Tab (or Shift+Tab) out of an editor: the next value in the row that can be typed into opens
	 * its editor, as Notion and Google Sheets keep you typing. Values that can't be typed into are
	 * stepped over; past the row's last one, the selection just moves.
	 */
	tabTo(at: CellRef, step: 1 | -1) {
		const ids = this.fieldIds
		for (let j = ids.indexOf(at.field) + step; j >= 0 && j < ids.length; j += step) {
			if (!this.canType(ids[j])) continue
			const next = { row: at.row, field: ids[j] }
			this.sel.pick(next)
			this.startEdit(next)
			return
		}
		this.sel.move(0, step)
	}

	/**
	 * Esc in an editor drops the edit, except in the title of a row New just made: there what was
	 * typed is kept (the row has nothing to go back to), and with nothing typed the row goes
	 * (escapeTitle), the same rule as a card's or list row's title.
	 */
	cancelEdit(typed?: string) {
		const at = this.sel.editing
		const one = !this.editTargets
		this.editTargets = null
		this.sel.stopEditing()
		if (at && one && at.field === this.primary?.id) this.escapeTitle(at.row, typed ?? '')
	}

	setAll(cells: CellRef[], text: string) {
		this.#heldCells(cells, (cells) => {
			const left = setAll(this.source, cells, text)
			const f = cells.length ? this.field(cells[0].field) : undefined
			if (left === cells.length && f) this.sayUnfit(f, text)
			else if (cells.length > 1) this.#say(`Set ${plural(cells.length - left, 'value')}${left ? ` · ${left} didn’t fit` : ''}`)
		})
		this.refocus()
	}
	/** Says that typed text didn't fit a property, whose value stays as it was. */
	sayUnfit(f: Field, text: string) {
		const said = text.length > 40 ? `${text.slice(0, 40)}…` : text
		this.tell(writable(this.source, f.id) ? `“${said}” doesn’t fit ${f.name}, so the old value stays` : `${f.name} can’t be changed`, null)
	}
	/** Whether a name that isn't one of a choice's options may be added as one: the source lets its properties change. */
	canAddOption = (f: Field) => !f.readOnly && !!this.source.can.editFields

	/** The fields a value can be set in from a menu or the bulk bar: the ones that show first, in the view's order, then the hidden ones. */
	get settableFields(): Field[] {
		if (!this.source.can.edit) return []
		const ok = (f: Field) => !f.readOnly && !f.computed && f.type !== 'image'
		const shown = this.fields.filter(ok)
		const ids = new Set(shown.map((f) => f.id))
		return [...shown, ...this.source.fields.filter((f) => ok(f) && !ids.has(f.id))]
	}

	/**
	 * Whether a click on a property's value in a list row or on a card edits it there (canSet), in
	 * place of opening the row: a value people type or pick, in a view and source that edit. Not the
	 * title, a picture, a formula's result or a calculated value.
	 */
	canSet(f: Field | undefined): boolean {
		return !!f && this.clickToEdit && !this.readOnly && !!this.source.can.edit && !f.readOnly && !f.computed && !f.formula && !f.primary && f.type !== 'image'
	}

	/** Row `row`'s value of `field` clicked in a list row or on a card: a checkbox ticks or clears itself (as in a table), anything else opens its editor at `at`. */
	setFrom(field: string, row: string, at: DOMRect) {
		const f = this.field(field)
		if (!f) return
		if (f.type === 'checkbox' && !this.kind(f)?.editor) return this.setAll([{ row, field }], this.cell(row, field).value === true ? 'no' : 'yes')
		this.setProperty(field, [row], at, true)
	}

	/** Opens `field`'s editor for `rows`, hanging from `at`; what's picked goes into every one of them (one undo step). `quiet`: no note on which rows. */
	setProperty(field: string, rows: string[], at: DOMRect, quiet = false) {
		if (!rows.length) return
		this.menu = null
		this.held(rows, [field], (rows) => (this.setting = quiet ? { field, rows, at, quiet } : { field, rows, at }))
	}

	/** Selects every typed value in a field that hides its formula, to clear them in one go. */
	selectOverrides(field: string) {
		const cells = overridesInField(this.source, field).filter((c) => this.rows.includes(c.row))
		if (!cells.length) return
		// The range spans from the first to the last; clearing it only touches typed values.
		const rows = cells.map((c) => this.rows.indexOf(c.row)).sort((a, b) => a - b)
		this.sel.pick({ row: this.rows[rows[0]], field })
		this.sel.pick({ row: this.rows[rows.at(-1)!], field }, true)
		this.#say(`${cells.length} typed over the formula. Delete clears them.`)
	}

	/**
	 * Opens Edit property on a property: as a popover beside `anchor` (a column's header, a page's
	 * property name), or, with no anchor, beside the property's column when the view has one.
	 */
	editProperty(field: string, anchor?: HTMLElement | null) {
		if (!this.field(field)) return
		const at = anchor ?? this.host?.querySelector<HTMLElement>(`[data-testid="header-${CSS.escape(field)}"]`) ?? null
		this.propertyFor = { field, anchor: at }
	}
	/**
	 * Deletes a property. A delete the source can undo goes at once, with Undo in the toast (rule 97);
	 * one it can't (`can.undoFields: false`), or a two-way relation, asks first (PropertyPopover's
	 * dialog). Returns whether it went at once.
	 */
	deleteProperty(field: string): boolean {
		const s = this.source
		const f = this.field(field)
		if (!f || f.primary || !s.removeField) return false
		if (s.can.undo && s.can.undoFields !== false && !f.reverse) {
			s.removeField(field)
			this.tell(`Deleted ${f.name}`)
			return true
		}
		this.deletingField = field
		return false
	}
	/** Opens the view's settings on a property's Edit property page (Customize view › Properties › the property). */
	editPropertyInSettings(field: string) {
		this.settingsField = field
		this.settings = 'property'
	}
	/**
	 * Opens a choice field's options to edit, when the source lets fields change; stops any typing
	 * first. From a view they're edited where every property is, Customize view › Properties › the
	 * property; from an open page (`anchor`, the property's name there), in Edit property beside it.
	 */
	editOptions(field: string, anchor?: HTMLElement | null) {
		this.cancelEdit()
		if (anchor) this.editProperty(field, anchor)
		else this.editPropertyInSettings(field)
	}
	/** Whether a field's options can be edited here. */
	canEditOptions = (f: Field) => (f.type === 'choice' || f.type === 'multi') && !f.readOnly && !!this.source.can.editFields && !!this.source.updateField

	toggleGroup(key: string) {
		toggleGroup(this.view, key)
		this.sel.prune()
	}
	/** Folds or unfolds a board's sub-group; saved with the view (ViewConfig.subgroup's `collapsed`). */
	toggleSubgroup(key: string) {
		toggleSubgroup(this.view, key)
		this.sel.prune()
	}

	overrides = (field: string) => overridesInField(this.source, field).length

	undo() {
		const v = this.#viewUndo.at(-1)
		let kept: string | undefined
		// The view's step is the latest when no source step came after it (or the source has none left).
		if (v && (v.at >= this.#srcSteps || !this.source.canUndo)) {
			this.#viewUndo = this.#viewUndo.slice(0, -1)
			v.undo()
			this.#viewRedo = [...this.#viewRedo, { ...v, at: this.#srcSteps }]
			this.#ticks++
		} else {
			if (!this.source.undo || !this.source.canUndo) return
			const back = this.#removed?.at === this.#srcSteps ? this.#removed.ids : null
			const fill = this.#filled?.at === this.#srcSteps ? this.#filled : null
			const trash = this.source.trashed?.()
			this.#replay(() => this.source.undo!())
			this.#srcSteps = Math.max(0, this.#srcSteps - 1)
			// A new row that had been filled in goes to the trash (MemorySource): say where it is.
			const binned = trash ? this.source.trashed!().length - trash.length : 0
			const one = binned === 1
			if (binned > 0) kept = this.more.trash ? `${one ? `The ${this.noun} is` : `The ${this.said(binned)} are`} in the Trash` : `Redo brings back the ${one ? this.noun : this.said(binned)} and what was in ${one ? 'it' : 'them'}`
			// Undoing a fill selects the values it was filled from again, as Sheets does, not the stretched range.
			if (fill) this.#selectFill(fill.from, fill.fields, fill.up)
			if (back) {
				this.#dropDeleteToast()
				const here = new Set(this.source.rows)
				const rows = back.filter((id) => here.has(id))
				if (rows.length) queueMicrotask(() => ((this.sel.rows = rows), (this.sel.rowAnchor = rows[0])))
			}
		}
		this.#say('Undone', 'redo', kept)
		this.refocus()
	}
	redo() {
		const v = this.#viewRedo.at(-1)
		if (v && (v.at <= this.#srcSteps || !this.source.canRedo)) {
			this.#viewRedo = this.#viewRedo.slice(0, -1)
			v.redo()
			this.#viewUndo = [...this.#viewUndo, { ...v, at: this.#srcSteps }]
			this.#ticks++
		} else {
			if (!this.source.redo || !this.source.canRedo) return
			this.#replay(() => this.source.redo!())
			this.#srcSteps++
			// Redoing a fill selects all it filled again.
			const fill = this.#filled?.at === this.#srcSteps ? this.#filled : null
			if (fill) this.#selectFill(fill.up ? [...fill.into, ...fill.from] : [...fill.from, ...fill.into], fill.fields, fill.up)
		}
		this.#say('Redone')
		this.refocus()
	}
	#replay(run: () => void) {
		this.#replaying = true
		try {
			run()
		} finally {
			this.#replaying = false
		}
	}

	/** Adds a row after `after`, else at `place` in the source's order (0: first), else last; its title ready to type, unless `rename` is false (then it's selected and brought into view). */
	addRow(after?: string, place?: number, { rename = true }: { rename?: boolean } = {}) {
		const s = this.source
		if (!s.addRow) return
		const at = after ? s.rows.indexOf(after) + 1 : place
		// The new row takes the fields' defaults and the view's scope, in the same undo step (fillNew).
		const scoped = newRowValues(this.view, s.fields, s.kinds).length > 0
		let id = ''
		const run = () => {
			id = s.addRow!(at)
			this.fillNew(id)
		}
		if (scoped && s.transact) s.transact(`New ${this.noun}`, run)
		else run()
		if (rename) this.startNew(id)
		else if (id) (this.sel.pickRow(id, 'only'), void this.reveal?.(id))
		return id
	}
	/**
	 * Gives a new row its fields' default options (Field.defaultOption) and the values the view's
	 * scope fixes (a project's tasks: its Project), as Notion does for a linked view, so the row
	 * shows in the view it was added to. Called inside the step that adds the row.
	 */
	fillNew(id: string) {
		const set = newRowValues(this.view, this.source.fields, this.source.kinds)
		if (set.length) this.source.write(set.map((v) => ({ row: id, field: v.field, value: v.value })))
	}

	/**
	 * Starts renaming a row in place, as F2 does: selects it, brings it into view, and puts the caret
	 * in its title (the table's title cell, else the title on its card or list row). For an app's
	 * own Rename command or menu item. False when the view has no title to type in, or no such row.
	 */
	rename(id: string): boolean {
		if (!this.canRename || !this.rows.includes(id)) return false
		this.sel.pickRow(id, 'only')
		this.#revealThenType(id)
		return true
	}

	/**
	 * After a title is kept with Shift+Enter ('new': a new row below, in its group, its title ready
	 * to type) or ⌘Enter ('open': the row's page). The table's title cell and an item's title both
	 * end here.
	 */
	afterTitle(id: string, how: 'new' | 'open') {
		if (how === 'open') this.open(id)
		else this.insertBeside(id, 'below')
	}

	/** Starts typing a new row's title: in the table's title column, else in place on its item. */
	typeTitle(id: string) {
		if (!this.primary) return
		if (this.layout === 'table') queueMicrotask(() => this.sel.edit({ row: id, field: this.primary!.id }))
		else this.renaming = id
	}

	/**
	 * Opens a row as a page (⌘↵, the row's Open button, the menu's Open, a link to it). Open is its
	 * own state, not a selection: the open row is marked (a lighter tint) but isn't selected, so it
	 * gets no bulk bar, and rows ticked beside it stay ticked. A table's selected values are let go,
	 * as Notion does: a range left on another row would still read as what the keys act on. The row
	 * that's already open, opened the same way (⌘↵ on the row the arrows took the peek to), is left
	 * as it is: there's nothing to open, and the selected value stays where the keys are.
	 */
	/** Told when the row already open is opened again (a click on it): ViewHost passes it on to `onopen`. */
	openedAgain: ((id: string, as: OpenAs) => void) | null = null
	open(id: string, as?: OpenAs) {
		if (!this.canOpen || this.isPending(id)) return
		if (id === this.opened && (as ?? this.openAs) === this.openAs) return this.openedAgain?.(id, this.openAs)
		if (!this.opened) this.#openedFrom = this.sel.focus?.field
		this.sel.clearRange()
		this.#show(id, as)
	}
	/**
	 * The open page moves to the row the table's arrows took the selected value to. Unlike
	 * `open`, the value stays selected: it's where the keys are.
	 */
	follow(id: string) {
		if (!this.canOpen || !this.opened) return
		this.#show(id)
	}
	#show(id: string, as?: OpenAs) {
		// A row opens as the view says (Open pages in); stepping to another keeps how the open one shows.
		as ??= this.opened ? this.openAs : openIn(this.view)
		if (!this.opened) this.handoff = this.#placeOf(id)
		const set = () => {
			this.opened = id
			this.openAs = as
		}
		if (this.swapOpen && !this.opened) this.swapOpen(set, id, as, true)
		else set()
	}
	/** Where the row being opened sat in the layout, from the layout's top: a table's side peek list shows it at that height. */
	handoff: { id: string; y: number } | null = null
	/** The open row is selected as the side peek's list marks it (`selectOpened`), not ticked by hand: the property of the table's value it was on, if any. */
	#marked: { field: string | undefined } | null = null
	/** The property of the table's value a row was opened from, before opening let it go. */
	#openedFrom: string | undefined
	#placeOf(id: string): { id: string; y: number } | null {
		const root = this.root
		const el = root?.querySelector(`[data-row-id="${CSS.escape(id)}"]`)
		return root && el ? { id, y: el.getBoundingClientRect().top - root.getBoundingClientRect().top } : null
	}
	/** The open row becomes the selection, as a list marks it: a table's selected values give way to it. */
	selectOpened() {
		const { sel, opened } = this
		if (!opened || (sel.rows.length && !sel.size)) return
		const field = sel.focus?.field ?? this.#openedFrom
		sel.pickRow(opened)
		this.#marked = { field }
	}
	/** Whether rows open as pages: not in a table of calculated values (Abilities.open). */
	/**
	 * The source ran the view's search and filters itself (a paged or query source), and there are
	 * some: no rows from it then means none matched, not that it has none.
	 */
	get narrowed() {
		return isPaged(this.source) && (!!this.view.search.trim() || filterRules(this.view).some((r) => ruleApplies(r, this.source.fields, this.kinds)))
	}

	/**
	 * Nothing in the source yet, and rows can be added: the layouts draw an "Add row" row in place
	 * of an empty message (design rule 91), and "New row" under the rows once there are some. A
	 * view whose scope lets no row in (ViewConfig.scope: a project with no tasks yet) is empty the
	 * same way, whatever the source holds.
	 */
	get empty() {
		return !!this.source.addRow && ((this.source.rows.length === 0 && !this.narrowed) || this.result.inScope === 0)
	}

	/**
	 * Puts the caret in the view's search (an app's `/`): the field in the toolbar, or, when the
	 * toolbar is too narrow for it, the search button's panel, opened.
	 */
	focusSearch() {
		this.searchAsked++
	}

	/** Opens the Filter panel with its properties listed for a new rule, to type a property's name (F, as in Linear). */
	askFilter() {
		this.settings = null
		this.panel = 'filter'
		this.filterAsked = true
	}

	get canOpen() {
		return this.source.can.open !== false && this.opens !== false
	}
	/** Whether a property's values can be typed into from the view: it isn't `readOnly`, nor is the view. */
	writes(f: Field | undefined): boolean {
		return !!f && !f.readOnly && !this.readOnly
	}
	/** Whether rows can be renamed in place (F2, a double-click on a title, Rename). */
	get canRename(): boolean {
		return this.writes(this.primary)
	}
	/**
	 * Closes the open row, keeping your place on it: the row that was open is left selected (in a
	 * table, its value), so you can see where you were and ↓ moves to the next row, not back to the
	 * top. A lone selected row or value follows it there, after stepping with the page's arrows. Focus in the page goes back to the view (rule 27).
	 */
	close() {
		const was = this.opened
		if (was && this.swapOpen) this.swapOpen(() => this.#close(), was, this.openAs, false)
		else this.#close()
	}
	#close() {
		const was = this.opened
		const marked = this.layout !== this.view.kind ? this.#marked : null
		this.#marked = null
		this.opened = null
		if (!was) return this.refocus()
		const { sel } = this
		// Back from the side peek's list, the table marks the list's row by the value it was on (else its
		// first), so it doesn't scroll sideways; a row ticked by hand stays ticked.
		if (marked && sel.rows.length === 1 && sel.rows[0] === was && !sel.size) sel.pick({ row: was, field: marked.field ?? this.fieldIds[0] })
		// The row stays marked: selected in a list, gallery or board, its first value in a table.
		if (sel.rows.length <= 1 && sel.size <= 1 && this.rows.includes(was)) {
			const field = sel.focus?.field ?? this.fieldIds[0]
			if (sel.focus || (this.view.kind === 'table' && !sel.rows.length && field)) {
				if (sel.focus?.row !== was) sel.pick({ row: was, field })
			} else sel.rows = [was]
			sel.rowAnchor = was
		}
		const at = typeof document === 'undefined' ? null : document.activeElement
		const inPage = !!at && at !== document.body && !!this.host?.contains(at) && !this.root?.contains(at) && !at.closest('.dv-view')
		if (inPage) setTimeout(() => this.root?.isConnected && this.root.focus({ preventScroll: true }))
		else this.refocus()
	}
	/** The next or previous row in the view, for the page's arrows. */
	step(by: 1 | -1) {
		if (!this.opened) return
		const at = this.order.indexOf(this.opened)
		if (at < 0) return
		const next = orderAt(this.order, at + by)
		if (!next || this.isPending(next)) return
		// The open row selected on its own (a list's mark) moves with it, as the arrow keys move it.
		const follows = this.sel.rows.length === 1 && this.sel.rows[0] === this.opened && !this.sel.size
		this.open(next)
		if (!follows) return
		this.sel.pickRow(next)
		this.reveal?.(next)
	}

	title(id: string) {
		const v = this.primary ? this.cell(id, this.primary.id).value : null
		// A rich title reads as its plain text (core/rich).
		return v == null || v === '' ? '' : isRich(v) ? plainText(v) : String(v)
	}
	/** Types a row's title; an empty one stays empty (it shows as "Untitled"). */
	/** `merge`: writes with the same key are one undo step (a title written as it's typed). */
	setTitle(id: string, text: string, merge?: string) {
		if (!this.primary || text === this.title(id)) return
		this.source.writeText([{ row: id, field: this.primary.id, text }], 'Rename', merge)
	}

	/**
	 * Copies of rows, each just after its row, with what was typed in them (formulas fill the rest)
	 * and their pages. A source that fetches pages is waited for first, so a copy never comes without
	 * its page: if one can't be read, nothing is copied and a toast says so.
	 */
	duplicate(ids: string[]) {
		const s = this.source
		if (!s.addRow || !ids.length) return
		if (!s.loadBody) return this.held(ids, s.fields.map((f) => f.id), () => this.#copyRows(ids))
		this.refocus()
		void Promise.all(ids.map(async (id) => s.loadBody!(id))).then(
			() => {
				// A row deleted while its page came isn't copied.
				const still = ids.filter((id) => (s.has ? s.has(id) : s.rows.includes(id)))
				if (still.length) this.held(still, s.fields.map((f) => f.id), () => this.#copyRows(still))
			},
			() => {
				const title = `Couldn’t duplicate ${this.said(ids.length)}`
				const description = `${ids.length === 1 ? 'Its page' : 'A page'} didn’t load, so nothing was copied.`
				if (!this.toaster) return this.tell(title, null, description)
				this.toaster.error(title, { description, action: { label: 'Try again', onClick: () => this.duplicate(ids) } })
			},
		)
	}
	#copyRows(ids: string[]) {
		const s = this.source
		const made: string[] = []
		const run = () => {
			for (const id of ids) {
				const copy = s.addRow!(s.rows.indexOf(id) + 1)
				made.push(copy)
				// Every stored value, read-only ones too (a picture made from the name): the copy is the same record,
				// less what the source stamped on it as a new row (its ID, when it was made and by whom).
				const edits = s.fields.flatMap((f) => {
					if (f.auto && s.stamps) return []
					const c = s.cell(id, f.id)
					return c.origin === 'typed' ? [{ row: copy, field: f.id, value: c.value }] : []
				})
				if (edits.length) s.write(edits)
				const body = s.body?.(id)
				if (body) s.setBody?.(copy, structuredClone($state.snapshot(body)))
			}
		}
		if (s.transact) s.transact(ids.length === 1 ? 'Duplicate' : `Duplicate ${this.said(ids.length)}`, run)
		else run()
		this.sel.rows = made
		this.sel.rowAnchor = made.at(-1) ?? null
		this.#say(`Duplicated ${this.said(ids.length)}`)
		this.refocus()
	}

	/** A new row just above or below `id`, in its group, ready to type its title. */
	insertBeside(id: string, where: 'above' | 'below') {
		const s = this.source
		if (!s.addRow) return
		const at = s.rows.indexOf(id) + (where === 'below' ? 1 : 0)
		const gf = this.view.group && this.field(this.view.group.field)
		let made = ''
		const run = () => {
			made = s.addRow!(at)
			this.fillNew(made)
			// The new row joins the same group: copy the grouping value.
			if (gf) {
				const c = s.cell(id, gf.id)
				if (c.origin === 'typed') s.write([{ row: made, field: gf.id, value: c.value }])
			}
		}
		if (s.transact) s.transact(`New ${this.noun}`, run)
		else run()
		this.startNew(made)
		return made
	}

	/** The row just made by New (its title not yet typed), and after how many source steps: Esc on it drops it. */
	#fresh: { id: string; at: number } | null = null
	/**
	 * After New made `id`: selects it, brings it into view (drawing it first in a layout that leaves
	 * rows off the screen undrawn, as rename does) and starts typing its title, in every layout; Esc
	 * keeps what was typed, and with nothing typed drops it (escapeTitle).
	 */
	startNew(id: string) {
		this.#fresh = id ? { id, at: this.#srcSteps } : null
		if (!id) return
		this.sel.pickRow(id, 'only')
		this.#revealThenType(id)
	}

	/**
	 * Brings a row into view, then puts the caret in its title. A layout that scrolls to draw the
	 * row redraws what it shows, so the title waits for the row to be drawn, or its field would go
	 * with the redraw.
	 */
	#revealThenType(id: string) {
		const shown = this.reveal?.(id)
		if (shown) void shown.then(() => this.typeTitle(id))
		else this.typeTitle(id)
	}

	/**
	 * Esc in a new row's title: a row just made by New, with nothing typed in its title, goes again,
	 * as Linear and Notion drop an empty new card. Its New is taken back (undone, when it is still
	 * the last change, so no "Untitled" row is left in the history); anything else is kept.
	 */
	/** A new row's title kept (Enter, a click away): it stays, even with nothing typed. */
	keepNew(id: string) {
		if (this.#fresh?.id === id) this.#fresh = null
	}
	/**
	 * Esc in a title (a table's title cell, a card's or list row's title). On a row New just made,
	 * what was typed is kept and the row stays, as Notion keeps a new row's typed name; with nothing
	 * typed the row goes (discardNew). On any other row it does nothing: the edit is just dropped.
	 */
	escapeTitle(id: string, typed: string): boolean {
		const t = typed.trim()
		if (this.#fresh?.id !== id || !t) return this.discardNew(id)
		this.keepNew(id)
		this.setTitle(id, t)
		return true
	}
	discardNew(id: string): boolean {
		const f = this.#fresh
		this.#fresh = null
		if (!f || f.id !== id || this.title(id) || !this.source.rows.includes(id)) return false
		const s = this.source
		if (s.undo && s.canUndo && f.at === this.#srcSteps) {
			this.#replay(() => s.undo!())
			this.#srcSteps = Math.max(0, this.#srcSteps - 1)
		} else if (s.removeRows) s.removeRows([id])
		else return false
		this.sel.clear()
		this.refocus()
		return true
	}

	/** Moves rows into a group (the menu's Move to), as if dragged there. */
	moveToGroup(ids: string[], to: string) {
		const g = this.result.groups
		if (!g || !this.canRegroup) return
		const from = g.find((x) => ids.every((id) => x.rows.includes(id)))?.key ?? NO_GROUP
		this.moveRowsBefore(ids, null, { from, to })
	}

	/**
	 * A new row in a group (a board column's "New"): it takes the group's value. On a board with
	 * sub-groups, New in a sub-group's column gives `subgroup` (its key) too, and the row takes both
	 * values in the one step.
	 */
	addRowIn(group: string, subgroup?: string, place?: number) {
		const gf = this.view.group && this.field(this.view.group.field)
		const into = gf && this.typeOf(gf).intoGroup
		const sf = subgroup !== undefined && subgroup !== NO_GROUP ? this.#subgroupField : undefined
		const s = this.source
		if (!s.addRow) return
		let id = ''
		const run = () => {
			id = s.addRow!(place)
			this.fillNew(id)
			const v = gf && into ? into(null, NO_GROUP, group, gf) : undefined
			const w = sf ? this.typeOf(sf).intoGroup?.(null, NO_GROUP, subgroup!, sf) : undefined
			const edits = [...(gf && v !== undefined && group !== NO_GROUP ? [{ row: id, field: gf.id, value: v }] : []), ...(sf && w !== undefined ? [{ row: id, field: sf.id, value: w }] : [])]
			if (edits.length) s.write(edits)
		}
		if (s.transact) s.transact(`New ${this.noun}`, run)
		else run()
		this.startNew(id)
		return id
	}

	/**
	 * A new row at the top (the toolbar's New with ViewHost's `newRow="top"`, as task managers and
	 * inboxes add): first in the source's order, in the first group when the view groups, its title
	 * ready to type. A sorted view puts it where its sort says.
	 */
	addRowFirst() {
		const g = this.result.groups?.[0]
		return g ? this.addRowIn(g.key, undefined, 0) : this.addRow(undefined, 0)
	}

	/** Whether rows can be deleted here: the source has `removeRows`, and lets people (Abilities.removeRows). */
	get canRemove() {
		const { can, removeRows } = this.source
		return !!removeRows && (can.removeRows ?? !!can.edit)
	}

	/**
	 * Deletes rows (Delete or ⌫ on selected rows, the row menu, the bulk bar, a page's menu) and says
	 * so in a toast naming what went, with Undo (design rule 97): Undo, or ⌘Z, brings them back where
	 * they were, values and page included. No confirm: the toast replaces it.
	 */
	removeRows(ids: string[]) {
		if (!this.canRemove || !ids.length) return
		const name = ids.length === 1 ? this.title(ids[0]) : ''
		// Triage: the row after the deleted ones (else the one before) is selected, ready for the next key.
		const gone = new Set(ids)
		const shown = this.rows
		const first = shown.findIndex((r) => gone.has(r))
		const after = this.triage && first >= 0 ? (shown.slice(first).find((r) => !gone.has(r)) ?? shown.slice(0, first).findLast((r) => !gone.has(r))) : undefined
		this.source.removeRows!(ids)
		this.sel.clear()
		if (after) {
			this.sel.pickRow(after, 'only')
			if (this.opened && gone.has(this.opened)) this.open(after)
		}
		// Undoing this step selects the rows again (they come back where they were).
		const removed = (this.#removed = { at: this.#srcSteps, ids })
		const done = this.deleteWords?.done ?? ((what: string) => `Deleted ${what}`)
		const said = done(this.said(ids.length))
		// The delete toast says it and offers Undo; with no toaster, the status bar does.
		if (this.toaster) this.#dropNoteToast()
		else this.#say(said)
		const title = name ? done(name.length > 48 ? `${name.slice(0, 47).trimEnd()}…` : name) : said
		if (this.toaster) {
			this.#deleteToast = this.toaster.show({
				status: 'success',
				title,
				action: {
					label: 'Undo',
					undo: true,
					onClick: () => this.#undelete(removed),
				},
			})
		}
		this.refocus()
	}
	/** The delete toast's Undo: takes back the delete while it's the last change, else brings the rows back out of the trash. */
	#undelete(removed: { at: number; ids: string[] }) {
		const s = this.source
		if (this.#removed === removed && removed.at === this.#srcSteps && s.canUndo && !((this.#viewUndo.at(-1)?.at ?? -1) >= this.#srcSteps)) return this.undo()
		const here = new Set(s.rows)
		const gone = removed.ids.filter((id) => !here.has(id))
		if (!gone.length) return
		if (s.restoreRows) s.restoreRows(gone)
		const now = new Set(s.rows)
		const back = gone.filter((id) => now.has(id))
		if (back.length) queueMicrotask(() => ((this.sel.rows = back), (this.sel.rowAnchor = back[0])))
		this.tell(back.length ? `Restored ${this.said(back.length)}` : 'The delete can’t be undone any more', back.length ? 'undo' : null)
		this.refocus()
	}
	#dropDeleteToast() {
		if (this.#deleteToast) this.toaster?.dismiss(this.#deleteToast)
		this.#deleteToast = null
	}

	/** Rows that a row action means: the selected ones when `id` is among them, else just `id`. */
	rowsFor(id: string) {
		return this.sel.isRow(id) ? this.rows.filter((r) => this.sel.isRow(r)) : [id]
	}

	/**
	 * Rows can be put in order by hand when the source can move them (it has `moveRows`, and its
	 * abilities say it may: `can.moveRows` and `can.edit`) and the view shows the source's own order (no sort).
	 */
	get canMoveRows() {
		const s = this.source
		return !!s.moveRows && !!s.can.moveRows && !!s.can.edit && !this.view.sorts.length
	}

	/**
	 * Moves the selected rows one step without a drag (⌘⇧↑ ↓ ← →, design rule: a way to move that
	 * isn't a drag, WCAG 2.5.7). Up and down move them past the row before or after them in their
	 * group, when rows can be put in order by hand; left and right move them to the group before or
	 * after (a board's next column), when the view groups by a property rows can be moved between.
	 * One undo step. False when nothing moved.
	 */
	moveSelected(dir: 'up' | 'down' | 'left' | 'right'): boolean {
		const ids = this.rows.filter((r) => this.sel.isRow(r))
		if (!ids.length) return false
		const groups = this.result.groups
		const home = groups?.find((g) => ids.every((id) => g.rows.includes(id)))
		if (dir === 'left' || dir === 'right') {
			if (!groups || !home || !this.canRegroup) return false
			const to = groups[groups.indexOf(home) + (dir === 'right' ? 1 : -1)]
			if (!to) return false
			this.moveToGroup(ids, to.key)
			this.#keepInView(ids[0])
			return true
		}
		if (!this.canMoveRows) return false
		// The rows they step past: those of their group, else the view's (without them).
		const line = (home ? home.rows : groups ? null : this.rows)?.filter((r) => !ids.includes(r))
		if (!line) return false
		const first = (home?.rows ?? this.rows).indexOf(ids[0])
		// Where the first of them sits among the others; up puts them one place before, down one after.
		const at = (home?.rows ?? this.rows).slice(0, first).filter((r) => !ids.includes(r)).length
		const to = dir === 'up' ? at - 1 : at + 1
		if (to < 0 || to > line.length) return false
		const g = home ? { from: home.key, to: home.key } : undefined
		this.moveRowsBefore(ids, line[to] ?? null, g)
		this.#keepInView(ids[0])
		return true
	}
	#keepInView(id: string) {
		queueMicrotask(() => {
			if (this.reveal) this.reveal(id)
			else (this.root ?? document).querySelector(`[data-row-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
		})
	}

	/** Whether a group can be hidden by itself (GroupRule.hidden): the view groups, and works out its own rows. */
	get canHideGroups() {
		return !!this.view.group && !this.paged
	}
	/** Hides one group and its rows (a board column's Hide); it's listed under Hidden groups to show again. */
	hideGroup(key: string) {
		const g = this.view.group
		if (!g || g.hidden?.includes(key)) return
		g.hidden = [...(g.hidden ?? []), key]
		this.sel.prune()
	}
	/** Shows a group hidden with `hideGroup` again. */
	showGroup(key: string) {
		const g = this.view.group
		if (!g?.hidden?.includes(key)) return
		const left = g.hidden.filter((k) => k !== key)
		if (left.length) g.hidden = left
		else delete g.hidden
	}
	/**
	 * Moves a group to `to` among the groups that show (a board column dragged by its header):
	 * the view's group order becomes Manual, as dragging in the Group panel makes it.
	 */
	moveGroup(key: string, to: number) {
		const g = this.view.group
		const shown = (this.result.groups ?? []).map((x) => x.key)
		const from = shown.indexOf(key)
		if (!g || from < 0 || to === from || to < 0 || to >= shown.length) return
		shown.splice(from, 1)
		shown.splice(to, 0, key)
		// Hidden groups keep their place in a manual order, after the ones that show.
		const rest = (g.order?.by === 'manual' ? (g.order.keys ?? []) : []).filter((k) => !shown.includes(k))
		g.order = { by: 'manual', keys: [...shown, ...rest] }
	}
	/** Whether the view's groups are a choice's options that can be renamed, recolored and deleted from the view. */
	get canEditGroups() {
		return !!this.#groupChoice
	}
	/** Renames a group: the option it is (a board column's Rename). */
	renameGroup(key: string, label: string) {
		const f = this.#groupChoice
		const name = label.trim()
		const o = f?.options?.find((x) => x.id === key)
		if (!f || !o || !name || name === o.label) return
		if (f.options!.some((x) => x.id !== key && x.label.toLowerCase() === name.toLowerCase())) {
			this.tell(`There's a group called ${name} already`, null)
			return
		}
		this.source.updateField!(f.id, { options: f.options!.map((x) => (x.id === key ? { ...x, label: name } : x)) })
	}
	/** Gives a group (the option it is) a color. */
	colorGroup(key: string, hue: Hue) {
		const f = this.#groupChoice
		if (!f?.options?.some((x) => x.id === key)) return
		this.source.updateField!(f.id, { options: f.options.map((x) => (x.id === key ? { ...x, hue } : x)) })
	}
	/**
	 * Deletes a group: the option goes, and its rows lose it, so they move to the "No …" group. One
	 * undo step, with a toast that says how many rows moved.
	 */
	deleteGroup(key: string) {
		const f = this.#groupChoice
		const o = f?.options?.find((x) => x.id === key)
		if (!f || !o) return
		const s = this.source
		const into = this.typeOf(f).intoGroup
		const had = s.rows.filter((r) => this.typeOf(f).groups(s.cell(r, f.id).value, f).some((k) => k.key === key))
		const run = () => {
			const edits = into ? had.flatMap((row) => {
				const v = into(s.cell(row, f.id).value, key, NO_GROUP, f)
				return v === undefined ? [] : [{ row, field: f.id, value: v }]
			}) : []
			if (edits.length) s.write(edits)
			s.updateField!(f.id, { options: f.options!.filter((x) => x.id !== key), ...(f.defaultOption === key ? { defaultOption: undefined } : {}) })
		}
		// The group's place and whether it was hidden come back with it.
		const { order, hidden } = this.view.group!
		this.#bothSteps(
			() => (s.transact ? s.transact(`Delete ${o.label}`, run) : run()),
			() => {
				const g = this.view.group
				if (!g) return
				if (order) g.order = order
				if (hidden) g.hidden = hidden
			},
			() => {
				const g = this.view.group
				if (g?.order?.by === 'manual' && g.order.keys?.includes(key)) g.order = { ...g.order, keys: g.order.keys.filter((k) => k !== key) }
				if (g?.hidden?.includes(key)) this.showGroup(key)
			},
		)
		this.tell(had.length ? `Deleted ${o.label}; ${this.said(had.length)} moved to No ${f.name}` : `Deleted ${o.label}`)
	}

	/** Rows can be dragged between groups when the grouping field takes a value from a group key. */
	get canRegroup() {
		const g = this.view.group && this.field(this.view.group.field)
		return !!g && !g.readOnly && !!this.typeOf(g).intoGroup && !!this.source.can.edit
	}

	/** The property a board's sub-groups split by, when the view has them (ViewConfig.subgroup). */
	get #subgroupField() {
		const v = this.view
		const f = v.subgroup && v.group && v.kind === 'board' && v.subgroup.field !== v.group.field ? this.field(v.subgroup.field) : undefined
		return f
	}
	/** Cards can be dragged between a board's sub-groups when their property takes a value from a group key. */
	get canMoveSubgroup() {
		const f = this.#subgroupField
		return !!f && !f.readOnly && !!this.typeOf(f).intoGroup && !!this.source.can.edit
	}

	/** Whether rows can be dragged at all here (to reorder, into another group, or under another row). */
	get canDragRows() {
		return this.canMoveRows || this.canRegroup || (this.canNest && this.view.kind === 'list')
	}

	/**
	 * The property that holds each row's parent, when rows can be nested by dragging one onto
	 * another: the view nests sub-items in this layout (ViewConfig.subitems) and the property can be
	 * written. Undefined otherwise.
	 */
	get nestField(): Field | undefined {
		const sub = this.view.subitems
		if (!sub || !this.source.can.edit) return undefined
		const f = this.field(sub.field)
		return f && !f.readOnly && subitemDisplay(sub, this.view.kind) === 'nested' ? f : undefined
	}
	/** Whether a row dragged onto another becomes its sub-item (Notion's sub-items, a docs sidebar's sub-pages). */
	get canNest() {
		return !!this.nestField
	}
	/** A row's parent row, when the view has sub-items (ViewConfig.subitems); null at the top level. */
	parentOf(id: string): string | null {
		const sub = this.view.subitems
		if (!sub) return null
		const rows = new Set(this.source.rows)
		const p = parentId(this.source.cell(id, sub.field).value, (r) => rows.has(r))
		return p === id ? null : p
	}
	/** The rows under `ids` at every depth (their sub-items, theirs, …), in the source's order, `ids` left out. */
	subtreeOf(ids: string[]): string[] {
		const sub = this.view.subitems
		if (!sub || !ids.length) return []
		const s = this.source
		const rows = new Set(s.rows)
		const kids = new Map<string, string[]>()
		for (const r of s.rows) {
			const p = parentId(s.cell(r, sub.field).value, (x) => rows.has(x))
			if (p && p !== r) kids.set(p, [...(kids.get(p) ?? []), r])
		}
		const under = new Set<string>()
		const walk = (id: string) => {
			for (const k of kids.get(id) ?? []) if (!under.has(k) && !ids.includes(k)) (under.add(k), walk(k))
		}
		ids.forEach(walk)
		return s.rows.filter((r) => under.has(r))
	}
	/** The grouping property, when a new group can be made from the view: a choice it can add an option to. */
	get #groupChoice(): Field | undefined {
		const g = this.view.group && this.field(this.view.group.field)
		return g && (g.type === 'choice' || g.type === 'multi') && !g.readOnly && !g.formula && this.source.updateField && this.source.can.editFields ? g : undefined
	}
	/** Whether the view can make a new group (New group): it groups by a choice that takes new options. */
	get canAddGroup() {
		return !!this.#groupChoice
	}
	/**
	 * New group: a new option on the property the view groups by, so an empty group shows for rows to
	 * be dragged into. Last in a manual group order. Returns its key (an option with that name
	 * already: that one's).
	 */
	addGroup(label: string): string | undefined {
		const f = this.#groupChoice
		const name = label.trim()
		if (!f || !name) return undefined
		const had = f.options?.find((o) => o.label.toLowerCase() === name.toLowerCase())
		if (had) {
			this.tell(`There's a group called ${had.label} already`, null)
			return had.id
		}
		const id = newId('opt')
		const hue = HUES.find((h) => !f.options?.some((o) => o.hue === h)) ?? 'gray'
		// The groups in the order they show now: a manual order that lists only some keeps the rest where they are.
		const shown = (this.result.groups ?? []).map((x) => x.key)
		this.source.updateField!(f.id, {
			options: sortOptions([...(f.options ?? []), { id, label: name, hue }], f.optionSort),
		})
		const g = this.view.group!
		if (g.order?.by === 'manual')
			g.order = {
				...g.order,
				keys: [...new Set([...(g.order.keys ?? []), ...shown])].filter((k) => k !== NO_GROUP).concat(id, shown.includes(NO_GROUP) || g.order.keys?.includes(NO_GROUP) ? [NO_GROUP] : []),
			}
		if (g.collapsed?.includes(id)) g.collapsed = g.collapsed.filter((k) => k !== id)
		this.tell(`New group: ${name}`)
		return id
	}

	/** Whether rows can be put in an order once (Sort once): the source takes a whole new order. */
	get canSortOnce() {
		return !!this.source.reorder
	}
	/**
	 * The orders the Sort once menus offer at once: the title A → Z and Z → A, then each date
	 * property's (up to three) Old → New and New → Old. Custom sort… does any other.
	 */
	get sortOnceOrders(): { label: string; rules: SortRule[]; key: string }[] {
		const t = this.primary
		const dates = this.source.fields.filter((f) => f.type === 'date').slice(0, 3)
		return [...(t ? [t] : []), ...dates].flatMap((f) =>
			(['asc', 'desc'] as const).map((dir) => ({
				key: `${f.id}:${dir}`,
				label: `${f.name} ${dirLabel(f, dir)}`,
				rules: [{ field: f.id, dir }],
			})),
		)
	}
	/** Sort rules in words, for a toast: "Title, A → Z", "Section, Start first, then Title, A → Z". */
	sortWords(rules: SortRule[]): string {
		return rules
			.flatMap((r) => {
				const f = this.field(r.field)
				return f ? [`${f.name}, ${dirLabel(f, r.dir)}`] : []
			})
			.join(', then ')
	}
	/**
	 * The sets of rows a Sort once puts in order, each sorted among the places it holds:
	 * - `parent`: that row's sub-items;
	 * - `group`: the group's rows that aren't sub-items of another row in it;
	 * - neither: every row the view holds (its top-level rows, where it nests sub-items).
	 * `subitems`: each of those rows' sub-items too, at every depth.
	 */
	#sortSets(scope: SortOnceScope): string[][] {
		const s = this.source
		const sub = this.view.subitems
		const shown = runQuery(s, {
			...this.view,
			sorts: [],
			subitems: undefined,
			loadLimit: undefined,
		})
		let top: string[]
		if (scope.parent !== undefined) top = s.rows.filter((r) => this.parentOf(r) === scope.parent)
		else if (scope.group !== undefined) top = shown.groups?.find((g) => g.key === scope.group)?.rows ?? []
		else top = shown.groups ? [...new Set(shown.groups.flatMap((g) => g.rows))] : shown.rows
		if (!sub) return [top]
		if (scope.parent === undefined) {
			const inSet = new Set(top)
			top = top.filter((r) => {
				const p = this.parentOf(r)
				return !p || !inSet.has(p)
			})
		}
		const sets = [top]
		if (scope.subitems) {
			const under = new Set(this.subtreeOf(top))
			const parents = [...top, ...s.rows.filter((r) => under.has(r))]
			for (const p of parents) {
				const kids = s.rows.filter((r) => under.has(r) && this.parentOf(r) === p)
				if (kids.length > 1) sets.push(kids)
			}
		}
		return sets
	}
	/**
	 * Sort once: puts rows in the order `rules` give, as their own order, and leaves
	 * the view as it is (in its own order, Manual). One undo step, said in a toast with Undo:
	 * "Sorted 12 items by Title, A → Z". Returns how many rows it sorted (0: nothing to sort, or
	 * already in that order).
	 */
	sortOnce(rules: SortRule[], scope: SortOnceScope = {}): number {
		const s = this.source
		if (!s.reorder || !rules.length) return 0
		const sets = this.#sortSets(scope).filter((x) => x.length > 1)
		const n = sets.reduce((a, x) => a + x.length, 0)
		const order = sortIntoPlace(s.rows, sets, rowComparator(s, rules))
		if (!n || order.every((r, i) => r === s.rows[i])) {
			this.tell(n ? 'Already in that order' : 'Nothing to sort', null)
			return 0
		}
		s.reorder(order)
		this.tell(`Sorted ${this.said(n)} by ${this.sortWords(rules)}`)
		return n
	}
	/**
	 * The Sort menu's Sort once: the view's sorts become the rows' own order (every row the view
	 * holds, sub-items too), and the sorts go, so the view is in its own order again and rows can be
	 * dragged. One undo step: Undo brings the sorts back and the order they replaced.
	 */
	sortViewOnce(): number {
		const rules = this.view.sorts.map((r) => ({ ...r }))
		const s = this.source
		if (!s.reorder || !rules.length) return 0
		const sets = this.#sortSets({ subitems: true }).filter((x) => x.length > 1)
		const n = sets.reduce((a, x) => a + x.length, 0)
		const order = sortIntoPlace(s.rows, sets, rowComparator(s, rules))
		const reorders = n > 0 && order.some((r, i) => r !== s.rows[i])
		this.#bothSteps(
			() => reorders && s.reorder!(order),
			() => (this.view.sorts = rules.map((r) => ({ ...r }))),
			() => (this.view.sorts = []),
		)
		this.tell(`Sorted ${this.said(n)} by ${this.sortWords(rules)}`, 'undo', 'The view is in manual order now.')
		return n
	}

	/** The value the parent property takes to point at `parent` (null: no parent). */
	#parentValue(f: Field, parent: string | null): Value {
		if (f.type === 'ref' && f.many) return parent ? [parent] : []
		return parent
	}

	/**
	 * Moves rows to sit before `before` (or last), and into group `to` when the view groups and
	 * they came from group `from`; on a board with sub-groups, into sub-group `to` as well, so a card
	 * dropped in another sub-group's column takes both values. One undo step.
	 *
	 * Where the view nests sub-items (`canNest`), a row's sub-items go with it (in the source's
	 * order and into the group it goes to), and `nest.parent` makes the rows sub-items of that row
	 * (null: top level). With `before` null and a parent, they go last under it. A parent among the
	 * moved rows or under them is refused.
	 */
	moveRowsBefore(ids: string[], before: string | null, group?: { from: string; to: string }, subgroup?: { from: string; to: string }, nest?: { parent: string | null }) {
		// A list the drop changes one of (a multi-choice's group) keeps the rest of it.
		const read = [group && this.view.group?.field, subgroup && this.#subgroupField?.id].filter((f) => !!f) as string[]
		this.held(ids, read, () => this.#moveRowsBefore(ids, before, group, subgroup, nest))
	}
	#moveRowsBefore(ids: string[], before: string | null, group?: { from: string; to: string }, subgroup?: { from: string; to: string }, nest?: { parent: string | null }) {
		const s = this.source
		const nf = this.nestField
		const carried = nf ? this.subtreeOf(ids) : []
		const moving = carried.length ? s.rows.filter((r) => ids.includes(r) || carried.includes(r)) : ids
		const parent = nf && nest ? nest.parent : undefined
		if (parent && moving.includes(parent)) return
		const reparents = parent !== undefined && ids.some((r) => this.parentOf(r) !== parent)
		const regroups = !!group && group.from !== group.to && this.canRegroup
		const resubs = !!subgroup && subgroup.from !== subgroup.to && this.canMoveSubgroup
		/** The last row where the drop lands (a group, or a sub-group's part of it), for a drop at its end. */
		const lastOf = () => {
			const r = this.result
			const groups = subgroup && r.subgroups ? r.subgroups.find((x) => x.key === subgroup.to)?.groups : r.groups
			return group && groups?.find((x) => x.key === group.to)?.rows.filter((row) => !ids.includes(row)).at(-1)
		}
		const place = () => {
			const rest = s.rows.filter((r) => !moving.includes(r))
			let to = before === null ? -1 : rest.indexOf(before)
			// Dropped onto a row: last under it, after its own last sub-item.
			if (to < 0 && parent) {
				const family = new Set([parent, ...this.subtreeOf([parent])])
				to = rest.findLastIndex((r) => family.has(r)) + 1
			}
			// Dropped at the end of a group: after that group's last row.
			if (to < 0) {
				const last = lastOf()
				if (last) to = rest.indexOf(last) + 1
			}
			return { rest, to: to < 0 ? rest.length : to }
		}
		// A drop that changes nothing (back where it was) is no undo step.
		if (!regroups && !resubs && !reparents && this.canMoveRows) {
			const { rest, to } = place()
			const after = [...rest]
			after.splice(to, 0, ...moving)
			if (after.every((r, i) => r === s.rows[i])) return
		} else if (!regroups && !resubs && !reparents) return
		const run = () => {
			const gf = this.view.group && this.field(this.view.group.field)
			const sf = this.#subgroupField
			const edits = [
				...(gf && group && regroups ? [{ f: gf, ...group }] : []),
				...(sf && subgroup && resubs ? [{ f: sf, ...subgroup }] : []),
			].flatMap(({ f, from, to }) =>
				moving.flatMap((row) => {
					const v = this.typeOf(f).intoGroup!(s.cell(row, f.id).value, from, to, f)
					return v === undefined ? [] : [{ row, field: f.id, value: v }]
				}),
			)
			if (nf && reparents)
				for (const row of ids)
					if (this.parentOf(row) !== parent)
						edits.push({
							row,
							field: nf.id,
							value: this.#parentValue(nf, parent!),
						})
			if (edits.length) s.write(edits)
			if (this.canMoveRows) s.moveRows!(moving, place().to)
		}
		if (s.transact) s.transact(`Move ${this.said(ids.length)}`, run)
		else run()
		// Dropped onto a closed parent: it opens, so the rows are seen where they went.
		if (parent && reparents) this.openRows.add(parent)
		// Says so with Undo, as every change does (design rule 97): ⌘Z already takes a move back.
		this.#say(parent && reparents ? `Moved ${this.said(ids.length)} into ${this.title(parent) || 'Untitled'}` : `Moved ${this.said(ids.length)}`)
	}
}

const listed = (names: string[]) => names.join(', ')
const plural = (n: number, what: string) => `${n.toLocaleString()} ${what}${n === 1 ? '' : 's'}`
/** What an import did besides adding rows, a sentence each: "New property: Owner. Left 1 value blank that didn't fit: “abc” in Points." */
export function importDetails(r: ImportResult): string | undefined {
	const out: string[] = []
	if (r.added.length) out.push(`New ${r.added.length === 1 ? 'property' : 'properties'}: ${listed(r.added)}.`)
	if (r.options.length) out.push(`New ${r.options.length === 1 ? 'option' : 'options'}: ${listed(r.options)}.`)
	if (r.skipped.length) out.push(`Skipped ${r.skipped.length === 1 ? 'column' : 'columns'}: ${listed(r.skipped)}.`)
	if (r.blank.length) {
		const shown = r.blank.slice(0, 3).map((b) => `“${b.text}” in ${b.field}`)
		const more = r.blank.length > 3 ? ` and ${r.blank.length - 3} more` : ''
		out.push(`Left ${r.blank.length === 1 ? '1 value' : `${r.blank.length} values`} blank that didn’t fit: ${listed(shown)}${more}.`)
	}
	return out.length ? out.join(' ') : undefined
}
