/**
 * A view's settings: which kind it is, which fields show and in what order, column widths and
 * wrapping, frozen columns, sorts, filters, grouping, hidden rows and the gallery's card look.
 * Plain data, saved with the document. Each helper changes a view in place,
 * so it works on a Svelte $state proxy and on a plain object in a test alike.
 */
import type { DateBy } from './date-groups'
import { isUnlisted, type Field, type FieldType, type Value } from './model'
import type { KindDefs } from './kinds'
import type { SubitemsConfig } from './subitems'
import { dayOf, GROUP_ARG, groupable, hasTime, isEmpty, typeOf } from './types'
import { refResolver } from './refs'

export type ViewKind = 'table' | 'gallery' | 'list' | 'board' | 'calendar' | 'graph'

export type FieldPref = { id: string; hidden?: boolean; width?: number; wrap?: boolean }
export type SortRule = { field: string; dir: 'asc' | 'desc' }
/**
 * One test of a filter. `through`: the rule tests a property of the rows a relation points at
 * rather than the relation itself (tasks where Project → Status is Active): `field` is the ref
 * field, `through` the id of a field of the related rows, and `op` and `value` are that field's.
 * A row passes when any row it points at passes; a row pointing at nothing doesn't. The related
 * rows' fields come from the app (RefResolver.related, or a SQL table's `related`).
 */
export type FilterRule = { id: string; field: string; op: string; value?: Value; through?: string }
/**
 * Rules inside the view's filter that match together, all or any of them. Groups nest: a group can
 * hold groups, as Notion's advanced filter does. The Filter panel offers a group inside a group
 * down to `MAX_FILTER_DEPTH`.
 */
export type FilterGroup = { id: string; match: 'all' | 'any'; rules: FilterItem[] }
/** How deep a filter's groups nest (the view's own list is level 1): what the Filter panel offers and the address reads. */
export const MAX_FILTER_DEPTH = 3
export type FilterItem = FilterRule | FilterGroup
/**
 * How a view orders its groups. `default`: the property's own order (a choice's options; values
 * ascending), turned around with `dir: 'desc'`. `manual`: `keys`, in the order dragged (groups not in it follow, in the default order).
 * `name`: by label. `count`: by how many rows. `summary`: by a summary (`kind`, from ./summary) of
 * `field` over each group's rows. "No …" is last (first with GroupRule.noValue). Ties fall back to the name, A → Z.
 */
export type GroupOrder = {
	by: 'default' | 'manual' | 'name' | 'count' | 'summary'
	dir?: 'asc' | 'desc'
	kind?: string
	field?: string
	keys?: string[]
}
export type GroupRule = {
	field: string
	collapsed: string[]
	/**
	 * Hide groups with no rows (the Group panel's "Hide empty groups"). Off, `false` and unset alike,
	 * empty groups show: every option of a choice, every thing a ref's resolver lists
	 * (RefResolver.groupList). A table, list or gallery still leaves out the groups a filter or search
	 * emptied; a board keeps its columns to drop into.
	 */
	hideEmpty?: boolean
	/**
	 * Keep every empty group while `hideEmpty` is off, as Notion does: those a filter or search
	 * emptied too, and the "No …" group even when no row is without a value. Unset: as above. Hide
	 * empty groups wins: with `hideEmpty` on, this does nothing.
	 */
	keepEmpty?: boolean
	order?: GroupOrder
	/**
	 * Groups hidden one by one, by key (Notion's Hidden groups): they don't show, nor do their rows.
	 * A board lists them at its end, each with its count, to show again.
	 */
	hidden?: string[]
	/** Where the "No …" group goes: last (unset, the default) or first (Notion's default). */
	noValue?: 'first' | 'last'
	/** A date property's groups: by month (unset), or relative to today, by the day, week or year (Notion's "Date by"). */
	dateBy?: DateBy
	/** The first day of a week group: Sunday (unset) or Monday. */
	mondays?: boolean
}

/** The field a rule groups by, as its groups see it: a date property with the rule's Date by. */
export const groupField = <F extends Field | undefined>(f: F, rule: Pick<GroupRule, 'dateBy' | 'mondays'> | null | undefined): F =>
	f && f.type === 'date' && rule && (rule.dateBy || rule.mondays) ? { ...f, dateBy: rule.dateBy, weekStart: rule.mondays ? 1 : 0 } : f

export type ViewConfig = {
	id: string
	name: string
	kind: ViewKind
	/** The view's own icon in its tab and menus (an Iconify name the kit's icons know, `IconName` in @parasolui/ui/icon; the core imports nothing outside itself, so a string here), Notion's view icon; unset, its layout's. */
	icon?: string
	/** Every field in the view's order, shown or not. */
	fields: FieldPref[]
	/** How many of the shown fields stay put when the table scrolls sideways; 0 (a new view's) freezes none. */
	frozen: number
	sorts: SortRule[]
	/** Rules and groups of rules; rows match all or any of them (`match`). */
	filters: FilterItem[]
	match: 'all' | 'any'
	/**
	 * The view's scope: rules the app sets that say what the view is about (a project's page showing
	 * its own tasks: "Project is this project"), not what its reader narrowed it to. A row has to
	 * match every item here, whatever `match` says, before the reader's `filters` are asked; an "any"
	 * group is one item, so a scope can be "this or that". The scope is never listed among the
	 * reader's rules, counted, cleared, copied to another view or put in the address. A view whose
	 * scope lets no row in says "Nothing here yet", a new row takes the scope's values (scopeValues),
	 * and a view grouped by a property the scope sets keeps only that group. ViewHost's `scopeChip`
	 * names the scope in the filter bar. Off unless set.
	 */
	scope?: FilterItem[]
	/**
	 * The page the view sits on, as its rows refer to it (`kind:id`): a project's page showing its
	 * tasks in a tab. Set by the app, never saved with the view. A relation rule whose value is
	 * This Page (`THIS_PAGE`, Notion's "This page") stands for it when the rows are asked for; on a
	 * view with no page, such a rule matches nothing. Off unless set.
	 */
	page?: string
	/**
	 * Quick filters, as Notion's: rules the app pins to the filter bar as chips, there before the
	 * reader picks anything. Each applies on top of `filters`, all of them together, whatever `match`
	 * says; one with no value yet filters nothing. The reader sets a chip's value; Clear (and the
	 * chip's own ×) empties the value and keeps the chip, since the reader has no way to add one
	 * back. They aren't in the address. Off unless set.
	 */
	quickFilters?: FilterRule[]
	/**
	 * Sub-items, as Notion's: rows nested under the row their `field` (a reference to a row of the
	 * same source) points at. A table and a list show them nested (behind a toggle before the title),
	 * flattened or not at all; a board and a gallery show each as its own card unless `onCards` says;
	 * a calendar and a graph never nest (core/subitems). Which parents are open isn't saved. Off
	 * unless set.
	 */
	subitems?: SubitemsConfig
	/**
	 * A load limit, as Notion's: a table, a list and a board show this many rows (in each group or
	 * column), then a Load more button that shows as many again. With nested sub-items it counts
	 * top-level rows, and a parent keeps the sub-items open under it. Counts and summaries are of
	 * every row, loaded or not. A gallery, a calendar and a graph show every row. Off unless set.
	 */
	loadLimit?: number
	group: GroupRule | null
	/**
	 * A board's sub-groups (Notion's "Sub-group"): a second property that splits the board into rows,
	 * each with its own cards in every column. A card dropped in another sub-group's column takes
	 * both values, as does New there. The rule works as `group`'s does: its own order, empty
	 * sub-groups (`hideEmpty`, `keepEmpty`), where "No …" goes (`noValue`); `collapsed` holds the
	 * folded ones, saved with the view. Board only: a table, list or gallery is as without it. It
	 * needs `group`, and a property other than the one the view groups by. Off unless set.
	 */
	subgroup?: GroupRule
	/** Rows hidden by hand in this view (not a filter: they stay hidden whatever the filters say). */
	hiddenRows: string[]
	showHidden: boolean
	search: string
	/** A table's row height (Layout settings' Row height): Compact, Normal or Roomy. */
	density: Density
	/** A summary under each column, by field id: count, sum… (see ./summary). */
	summaries: Record<string, string>
	/**
	 * A gallery's and a board's cards (a list uses `cover` and `fit` for its pictures). `cover` is the
	 * picture property on top; `preview` puts the row's page there instead: its content (`content`,
	 * cut at `length`) or the first picture in it (`image`). `masonry`: each card keeps its own
	 * height (a picture its own shape) instead of lining up in rows of one height.
	 */
	gallery: { size: 's' | 'm' | 'l'; cover: string | null; fit: 'cover' | 'contain'; showNames: boolean; preview?: 'content' | 'image'; length?: PreviewLength; masonry?: boolean }
	/** A calendar's settings (Layout settings); see `calendarOf`. */
	calendar?: CalendarPrefs
	/** A graph's settings (Layout settings); see `graphOf`. */
	graph?: GraphPrefs
	/** How a row's page opens: beside the view (`side`, the default), in a dialog over it (`center`), or in its place (`page`). Notion's "Open pages in". */
	openIn?: OpenIn
	/** A table's side peek (Layout settings' "While side peek is open"); see `SidePeek`. */
	sidePeek?: SidePeek
	/** A table's lines between columns (Layout settings). On unless set false. */
	lines?: boolean
	/** A table's rows (Layout settings): a rule between them (`lines`, the default), every other row tinted (`stripes`), or neither (`none`). */
	rowStyle?: RowStyle
	/**
	 * Show page icon (Layout settings, Notion's): each row's page icon before its title, and the
	 * default page icon on a row with none of its own, so titles line up. Every layout. On unless set
	 * false; only a source with a page icon field (Field.pageIcon) has icons to show.
	 */
	pageIcons?: boolean
	/** A list's titles: a click on one renames it in place, and Open shows beside it on hover (Layout settings). */
	titleRenames?: boolean
	/** A list's rows: picture side, a property at the end of the title line, how many lines (Layout settings; ListRows). */
	list?: ListRows
	/** A row's page (ItemPage) folds its Calculated group away. Kept with the view, so it holds on every page of it. */
	calculatedClosed?: boolean
	/** A row's page (ItemPage) folds its Properties away under their heading. Kept with the view, as calculatedClosed. */
	propertiesClosed?: boolean
	/**
	 * What the view had in the layouts it has left, by layout (LayoutPrefs): switch a table to a
	 * gallery and back and the table's properties, their order, its grouping and the cards' look are
	 * as they were. The layout in use keeps its own at the top of the view as ever (`fields`,
	 * `gallery`, `group`, `subgroup`), so a view saved before this, with no `layouts`, is the same
	 * view. Filters and sorts are the view's in every layout. See `rememberLayout`.
	 */
	layouts?: Partial<Record<ViewKind, LayoutPrefs>>
}

/**
 * A layout's own setup, kept while the view shows another layout: which properties show and in
 * what order (with a table's widths and wrapping), the cards' look (cover, size, fit, names) and
 * the grouping (a board's columns). A layout's options no other layout reads (a calendar's date
 * property, a list's rows, a table's row height) stay at the top of the view and need no copy here.
 */
export type LayoutPrefs = { fields: FieldPref[]; gallery?: ViewConfig['gallery']; group?: GroupRule | null; subgroup?: GroupRule }

const copyOf = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)))

/**
 * Switches the view's layout, keeping each layout's own setup (LayoutPrefs): the one being left is
 * put away under `layouts`, and the one switched to comes back as it was left. A layout the view
 * has never shown starts from what the view has now. Changes nothing else (the view's name, filters
 * and sorts stay). Returns whether the layout had a setup to come back to.
 */
export function rememberLayout(view: ViewConfig, kind: ViewKind): boolean {
	const from = view.kind
	if (from === kind) return false
	const layouts = { ...(copyOf(view.layouts) ?? {}) }
	const left: LayoutPrefs = { fields: copyOf(view.fields), gallery: copyOf(view.gallery), group: copyOf(view.group ?? null) }
	if (view.subgroup) left.subgroup = copyOf(view.subgroup)
	layouts[from] = left
	const back = layouts[kind]
	delete layouts[kind]
	view.kind = kind
	if (back) {
		view.fields = back.fields
		if (back.gallery) view.gallery = back.gallery
		view.group = back.group ?? null
		if (back.subgroup) view.subgroup = back.subgroup
		else delete view.subgroup
	}
	view.layouts = layouts
	return !!back
}

/**
 * A calendar view: the date property its rows sit on (Notion's "Show calendar by"; the first date
 * property when unset), an optional End date property they run to (a row spans its days), the span
 * (Month, Week, 3 days or Day; all but Month show the hours), whether weeks start on Monday (else
 * Sunday), Show weekends (on unless turned off), Color by (a choice property whose option colours
 * the rows; the theme's colour when unset) and whether the sidebar listing the rows is open.
 */
export type CalendarPrefs = {
	field?: string | null
	end?: string | null
	span?: 'month' | 'week' | '3day' | 'day'
	mondays?: boolean
	weekends?: boolean
	color?: string | null
	sidebar?: boolean
	/**
	 * The most lines an event's title takes before it ends in "…" (Title lines; one when unset).
	 * With 2 or 3 every event in the month is as tall; `'auto'` lets each title wrap to the lines it
	 * needs (up to MAX_TITLE_LINES), and a week's lanes are each as tall as their tallest event.
	 */
	titleLines?: 2 | 3 | 'auto'
}

/** A calendar view's settings, with what's unset or gone filled in: the date and end properties as fields. */
export function calendarOf(view: ViewConfig, fields: Field[]): { field: Field | null; end: Field | null; span: 'month' | 'week' | '3day' | 'day'; weekStart: 0 | 1; weekends: boolean; color: Field | null; sidebar: boolean; titleLines: 1 | 2 | 3 | 'auto' } {
	const c = view.calendar ?? {}
	const dates = fields.filter((f) => f.type === 'date')
	const field = dates.find((f) => f.id === c.field) ?? dates[0] ?? null
	const end = c.end ? (dates.find((f) => f.id === c.end && f.id !== field?.id) ?? null) : null
	const color = c.color ? (fields.find((f) => f.id === c.color && (f.type === 'choice' || f.type === 'multi')) ?? null) : null
	const titleLines = c.titleLines === 2 || c.titleLines === 3 || c.titleLines === 'auto' ? c.titleLines : 1
	return { field, end, span: c.span ?? 'month', weekStart: c.mondays ? 1 : 0, weekends: c.weekends !== false, color, sidebar: !!c.sidebar, titleLines }
}

/**
 * A graph view: rows as cards with arrows between them. `field` is the ref property the arrows come
 * from (a row that names another in it comes after it: an arrow from that row to this one; the first
 * ref property when unset). Cards sit in columns by how many steps they are from a row nothing
 * points into, unless dragged: `positions` holds the places cards were dragged to, by row id.
 */
export type GraphPrefs = { field?: string | null; positions?: Record<string, { x: number; y: number }> }

/** A graph view's settings, with what's unset or gone filled in: the ref property as a field. */
export function graphOf(view: ViewConfig, fields: Field[]): { field: Field | null; positions: Record<string, { x: number; y: number }> } {
	const g = view.graph ?? {}
	const refs = fields.filter((f) => f.type === 'ref')
	const field = refs.find((f) => f.id === g.field) ?? refs[0] ?? null
	return { field, positions: g.positions ?? {} }
}

/**
 * A list's rows, for lists that read like a mail or contacts list (Layout settings):
 * - `picture`: the picture property (`gallery.cover`) at the row's start, square like an avatar, or
 *   at its end (the default).
 * - `aside`: a property shown at the end of the title line, right-aligned (a date or time, as in Mail).
 *   `asidePlace: 'above'` puts it on a line of its own above the title, at the start (Evernote's date).
 * - `titleLines`: the most lines a title takes before it ends in "…". With `lines` unset (Auto) it's
 *   Title lines: 1, 2 or 3, and unset lets a title wrap as far as it needs. With `lines` set, 2 or more
 *   lets a title wrap to a second line (Wrap titles); a one-line row keeps it to one.
 * - `lines`: how many lines a row takes. 1: the title alone. 2: the properties under it, on one line
 *   cut to fit. 3: then a preview line, `preview`: the page's content (`'content'`) or a text
 *   property, cut to one line (a mail's opening words). Unset: the properties wrap as they need.
 *   `previewLines` (2 or 3) gives the preview more room, and with it or `titleLines: 2` a row is a
 *   card of a set height whose lines are shared: the title takes what it wraps to, the properties
 *   one line when the row has a value among them, and the preview the rest (maybe none). A card has
 *   no placeholders for empty properties: one would always take the preview's line.
 * - `unread`: a checkbox property that marks a row unread, as Mail and Notion's inbox do: while it's
 *   checked the row's title is bolder and a dot sits at the end of its title. Unset: no mark.
 * - `initials`: the property whose first letter a row with no picture shows in the picture's place
 *   at the row's start (a contact's initial, as Mail and Contacts draw a sender with no photo); a
 *   picture that fails to load shows it too. Unset: such a row keeps a blank slot.
 * - `inline`: one line, the properties at the end of the title's line (Notion's list), so a block of
 *   a page shows many rows.
 * - `empty`: what a shown property with no value shows (Layout settings' Empty properties): a faint
 *   placeholder a click on opens that property's editor, as an empty Due date in Things or Todoist
 *   is something to click. Unset: an empty property is left out.
 * - `placeholders`: a property's own placeholder, by its id, over `empty`: its own words
 *   ("No due date"), or `hide` to leave that one out.
 * - `check`: a property drawn as a checkbox at the row's start, as Things and Todoist draw a task's
 *   (Layout settings' Checkbox): a checkbox property, or a choice property with a group that counts
 *   as Unchecked and one that counts as Checked (ChoiceGroup.counts, `canCheck`). A click ticks it
 *   or unticks it; on an in-between box (a dash), Option/Alt-click or a long press it opens the choices. Checked rows are struck through, and the
 *   property isn't shown again among the row's values.
 */
export type ListRows = {
	picture?: 'start' | 'end'
	aside?: string | null
	asidePlace?: 'end' | 'above'
	titleLines?: 1 | 2 | 3
	lines?: 1 | 2 | 3
	previewLines?: 1 | 2 | 3
	preview?: string | null
	unread?: string | null
	initials?: string | null
	inline?: boolean
	empty?: PlaceholderShow | null
	placeholders?: Record<string, Placeholder>
	check?: string | null
}
/**
 * How a placeholder reads: the property's icon (its own `Field.icon`, else its type's), its name,
 * both, the placeholder's own text, or the icon and that text.
 */
export type PlaceholderShow = 'icon' | 'name' | 'icon-name' | 'text' | 'icon-text'
/** One property's placeholder in a list row (ListRows.placeholders). `text` is the words `text` and `icon-text` show; left out, the property's name. */
export type Placeholder = { show: PlaceholderShow | 'hide'; text?: string }
/**
 * The placeholder a list row shows for a property with no value, or null for none: the property's
 * own (ListRows.placeholders), else the list's (ListRows.empty). Only for a property a person can
 * set from the row: not the title, a checkbox (unticked is a value), or one the source fills in.
 */
export function listPlaceholder(view: ViewConfig, f: Field): { icon: boolean; text: string } | null {
	if (f.primary || f.type === 'checkbox' || f.type === 'image' || f.readOnly || f.computed || f.auto || f.pageCover || f.pageIcon) return null
	const own = view.list?.placeholders?.[f.id]
	const show = own ? own.show : view.list?.empty
	if (!show || show === 'hide') return null
	const icon = show.startsWith('icon')
	const text = show === 'icon' ? '' : show === 'text' || show === 'icon-text' ? own?.text || f.name : f.name
	return { icon, text }
}
/** A list's row settings, with the defaults filled in. */
export const listRows = (view: ViewConfig) => ({
	picture: view.list?.picture ?? 'end',
	aside: view.list?.aside ?? null,
	asidePlace: view.list?.asidePlace ?? 'end',
	// A row of set lines wraps a title to two at most (Wrap titles); on Auto it's the view's own (Title lines).
	titleLines: view.list?.lines || view.list?.inline ? (Math.min(view.list.titleLines ?? 1, 2) as 1 | 2) : (view.list?.titleLines ?? 1),
	lines: view.list?.lines ?? null,
	previewLines: view.list?.previewLines ?? 1,
	preview: view.list?.preview ?? null,
	unread: view.list?.unread ?? null,
	initials: view.list?.initials ?? null,
	// Only when set: a list that doesn't ask for it reads exactly as before.
	...(view.list?.inline ? { inline: true as const } : {}),
	...(view.list?.check ? { check: view.list.check } : {}),
})
/**
 * A list row is a card (ListRows.previewLines, .titleLines): three lines with a preview, and either
 * a preview of more than one line or titles that wrap. Its lines are shared, so it shows no
 * placeholders for empty properties.
 */
export const listCard = (view: ViewConfig): boolean => {
	const r = view.list
	return r?.lines === 3 && !!r.preview && ((r.previewLines ?? 1) > 1 || (r.titleLines ?? 1) > 1)
}
/** The properties a list row draws on its own (the title-line one, the preview, the unread mark, the checkbox), so its property line leaves them out. */
export const listOwnFields = (view: ViewConfig): Set<string> => {
	const r = view.list
	return new Set([r?.aside, r?.lines === 3 && r.preview !== 'content' ? r.preview : null, r?.unread, r?.check].filter((x): x is string => !!x))
}
/** The letter a row with no picture shows in its place: the text's first letter or digit, upper case (an emoji or a mark before it is skipped). None: ''. */
export function initialOf(text: string | null | undefined): string {
	return (text ?? '').match(/[\p{L}\p{N}]/u)?.[0].toLocaleUpperCase() ?? ''
}
/**
 * A date as a mail list shows it at the end of the title line, short so the title keeps the room:
 * the time for today ("9:42 AM"), the month and day this year ("Nov 22"), else the short date
 * ("11/22/25"). Not a date (or not a day at all): undefined, and the caller formats it as usual.
 */
export function shortWhen(v: Value, now = new Date()): string | undefined {
	const day = dayOf(v)
	if (!day) return undefined
	const [y, m, d] = day.split('-').map(Number)
	const at = new Date(y, m - 1, d)
	const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
	if (day === today && hasTime(v)) return new Date(v as string).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
	if (y === now.getFullYear()) return at.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
	return at.toLocaleDateString(undefined, { year: '2-digit', month: 'numeric', day: 'numeric' })
}

export type OpenIn = 'side' | 'center' | 'page'
export const OPEN_IN: { value: OpenIn; label: string }[] = [
	{ value: 'side', label: 'Side peek' },
	{ value: 'center', label: 'Center peek' },
	{ value: 'page', label: 'Full page' },
]
/** How a row's page opens in this view. */
export const openIn = (view: ViewConfig): OpenIn => view.openIn ?? 'side'
/** What a row's Open button says it does, in this view. */
export const openTip = (view: ViewConfig) => ({ side: 'Open in side peek', center: 'Open in center peek', page: 'Open as full page' })[openIn(view)]

/**
 * What a table shows while a row is open in the side peek: the table (the default), or, once the
 * view says `show: 'list'`, the view as a list beside the page (the "row to details" pattern), its
 * rows in the same groups, sorts and filters. The list has its own properties (`fields`: the Property visibility panel's List tab),
 * shown, hidden and ordered apart from the table's; unset, `peekListFields` picks them.
 */
export type SidePeek = { show?: PeekShows; fields?: FieldPref[] }
export type PeekShows = 'table' | 'list'
export const PEEK_SHOWS: { value: PeekShows; label: string }[] = [
	{ value: 'table', label: 'Keep table' },
	{ value: 'list', label: 'Show as list' },
]
/** What a table shows beside an open side peek when the view hasn't said. */
export const PEEK_SHOWS_DEFAULT: PeekShows = 'table'
/** What the view shows while a row is open in the side peek; only a table can show a list. */
export const peekShows = (view: ViewConfig): PeekShows => (view.kind === 'table' ? (view.sidePeek?.show ?? PEEK_SHOWS_DEFAULT) : 'table')
/** How many properties the side peek's list shows under the title until its own are set. */
const PEEK_LIST_SHOWS = 2
/** The types whose values read in a list row's one line: short ones, not long text, links or pictures. */
const PEEK_LIST_TYPES = new Set<FieldType>(['choice', 'multi', 'date', 'ref', 'number', 'checkbox'])

/**
 * The side peek's list's properties, in order, with which are hidden: its own once set, else the
 * table's order with the title and the table's first few short-valued shown properties showing.
 */
export function peekListFields(view: ViewConfig, fields: Field[]): FieldPref[] {
	const own = view.sidePeek?.fields
	if (own) return own
	const shown = new Set(
		shownFields(view, fields)
			.filter((f) => !f.primary && PEEK_LIST_TYPES.has(f.type))
			.slice(0, PEEK_LIST_SHOWS)
			.map((f) => f.id),
	)
	return orderedFields(view, fields).map(({ field }) => ({ id: field.id, hidden: (!field.primary && !shown.has(field.id)) || undefined }))
}

/**
 * The view as the side peek's list draws it: a list whose properties are `peekListFields`, and the
 * view itself for everything else, so the field helpers (setHidden, moveFieldBefore) work on the
 * list's own. `keep` writes the list's properties into the view first, for a change to land there.
 */
export function peekListView(view: ViewConfig, fields: Field[], keep = false): ViewConfig {
	if (keep && !view.sidePeek?.fields) view.sidePeek = { ...view.sidePeek, fields: peekListFields(view, fields) }
	return new Proxy(view, {
		get: (target, prop) => (prop === 'kind' ? 'list' : prop === 'fields' ? peekListFields(target, fields) : Reflect.get(target, prop)),
		set: (target, prop, value) => {
			if (prop !== 'fields') return Reflect.set(target, prop, value)
			target.sidePeek = { ...target.sidePeek, fields: value }
			return true
		},
	})
}

/**
 * How much of a page's content a card shows: a height (px), a number of blocks, or all of it.
 * In a gallery of one card height the content fills the cover's box, cut at the same place.
 */
export type PreviewLength = 's' | 'm' | 'l' | 'b3' | 'b5' | 'b10' | 'all'
export const PREVIEW_LENGTHS: { value: PreviewLength; label: string; px?: number; blocks?: number }[] = [
	{ value: 's', label: 'Small', px: 120 },
	{ value: 'm', label: 'Medium', px: 200 },
	{ value: 'l', label: 'Large', px: 320 },
	{ value: 'b3', label: '3 blocks', blocks: 3 },
	{ value: 'b5', label: '5 blocks', blocks: 5 },
	{ value: 'b10', label: '10 blocks', blocks: 10 },
	{ value: 'all', label: 'Whole page' },
]
export const previewLength = (view: ViewConfig) => PREVIEW_LENGTHS.find((l) => l.value === (view.gallery.length ?? 'm')) ?? PREVIEW_LENGTHS[1]

/** What sits on top of a card: nothing, a picture property, or the row's page (its content or its first picture). */
export type CardPreview = { kind: 'none' } | { kind: 'field'; field: string } | { kind: 'content' } | { kind: 'image' }
export function cardPreview(view: ViewConfig): CardPreview {
	const g = view.gallery
	if (g.preview) return { kind: g.preview }
	return g.cover ? { kind: 'field', field: g.cover } : { kind: 'none' }
}

/** The picture property a view draws on top of its items (so it isn't listed again under them): a list's picture, or a card's cover when the card shows one. */
export const shownCover = (view: ViewConfig) => (view.kind === 'list' || !view.gallery.preview ? view.gallery.cover : null)

/** Cards (a gallery's, a board's) can hide their title too, so a card is its preview alone (Notion's). */
export const hidesTitle = (view: ViewConfig) => view.kind === 'gallery' || view.kind === 'board'

const DEFAULT_WIDTH: Record<Field['type'], number> = { text: 220, url: 180, email: 200, phone: 150, number: 110, date: 140, choice: 150, multi: 200, checkbox: 90, image: 100, ref: 200 }
export const MIN_WIDTH = 64
export const widthOf = (view: ViewConfig, f: Field) => view.fields.find((p) => p.id === f.id)?.width ?? (f.primary ? 260 : DEFAULT_WIDTH[f.type])

let n = 0
export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(n++).toString(36)}`

export function makeView(fields: Field[], patch: Partial<ViewConfig> = {}): ViewConfig {
	return {
		id: newId('view'),
		name: 'Table',
		kind: 'table',
		fields: fields.map((f) => ({ id: f.id, hidden: f.pageCover || f.pageIcon || isUnlisted(f) || undefined })),
		// No column is frozen until the app or the person freezes one.
		frozen: 0,
		sorts: [],
		filters: [],
		match: 'all',
		group: null,
		hiddenRows: [],
		showHidden: false,
		search: '',
		density: 'compact',
		// A new table counts its rows under the title column, as a calculation like any other.
		summaries: Object.fromEntries(fields.filter((f) => f.primary).slice(0, 1).map((f) => [f.id, 'count'])),
		// Cards show the first picture property; the page cover only when there's no other.
		gallery: { size: 'm', cover: (fields.find((f) => f.type === 'image' && !f.pageCover) ?? fields.find((f) => f.pageCover))?.id ?? null, fit: 'cover', showNames: false },
		...patch,
	}
}

export type RowStyle = 'lines' | 'stripes' | 'none'
/** Row style's choices, in the words Google Sheets and macOS use. */
/** A table's row height, as Layout settings names it. */
export type Density = 'compact' | 'normal' | 'roomy'
/** The row heights in Layout settings' Row height, lowest first, with each one's height in pixels. */
export const ROW_HEIGHTS: { value: Density; label: string; px: number }[] = [
	{ value: 'compact', label: 'Compact', px: 34 },
	{ value: 'normal', label: 'Normal', px: 40 },
	{ value: 'roomy', label: 'Roomy', px: 48 },
]
/** A table row's height in pixels for the view's Row height (Compact when it's one this doesn't know). */
export const rowHeightOf = (view: Pick<ViewConfig, 'density'>): number => (ROW_HEIGHTS.find((h) => h.value === view.density) ?? ROW_HEIGHTS[0]).px

export const ROW_STYLES: { value: RowStyle; label: string }[] = [
	{ value: 'lines', label: 'Lines' },
	{ value: 'stripes', label: 'Alternating colors' },
	{ value: 'none', label: 'None' },
]
/** How a table's rows are told apart (ViewConfig.rowStyle): lines unless set. */
export const rowStyleOf = (view: ViewConfig): RowStyle => view.rowStyle ?? 'lines'
/** Whether a table draws lines between its columns (on unless turned off). */
export const showsLines = (view: ViewConfig) => view.lines !== false
/** Whether a click on an item's title renames it: a list's option only. */
/** Whether the view shows its rows' page icons (ViewConfig.pageIcons): on unless turned off. */
export const showsPageIcons = (view: ViewConfig) => view.pageIcons !== false
export const titleRenames = (view: ViewConfig) => view.kind === 'list' && !!view.titleRenames

/** Brings a view's field list in line with the source's: new fields join at the end, removed ones go. */
export function syncFields(view: ViewConfig, fields: Field[]) {
	const known = new Set(fields.map((f) => f.id))
	const listed = new Set(view.fields.map((p) => p.id))
	if (view.fields.some((p) => !known.has(p.id))) view.fields = view.fields.filter((p) => known.has(p.id))
	// The page cover joins hidden, as in a new view.
	for (const f of fields) if (!listed.has(f.id)) view.fields.push({ id: f.id, hidden: f.pageCover || f.pageIcon || isUnlisted(f) || undefined })
	// Only writes what changed, so an effect that calls this doesn't wake itself.
	if (view.sorts.some((s) => !known.has(s.field))) view.sorts = view.sorts.filter((s) => known.has(s.field))
	const gone = (r: FilterRule) => !known.has(r.field)
	if (flatRules(view.filters).some(gone)) {
		// A group keeps what's left of it; one with nothing left goes.
		const prune = (items: FilterItem[]): FilterItem[] =>
			items.flatMap<FilterItem>((x) => {
				if (!isFilterGroup(x)) return gone(x) ? [] : [x]
				const rules = prune(x.rules)
				return rules.length ? [{ ...x, rules }] : []
			})
		view.filters = prune(view.filters)
	}
	if (view.quickFilters?.some(gone)) view.quickFilters = view.quickFilters.filter((r) => !gone(r))
	if (view.subitems && !known.has(view.subitems.field)) delete view.subitems
	if (view.group && !known.has(view.group.field)) view.group = null
	if (view.group?.order?.field && !known.has(view.group.order.field)) view.group.order = undefined
	if (view.subgroup && !known.has(view.subgroup.field)) delete view.subgroup
	if (view.subgroup?.order?.field && !known.has(view.subgroup.order.field)) view.subgroup.order = undefined
	// The side peek's list keeps to the properties there are; a new one joins it hidden.
	const peek = view.sidePeek?.fields
	if (peek) {
		if (peek.some((p) => !known.has(p.id))) view.sidePeek!.fields = peek.filter((p) => known.has(p.id))
		const inPeek = new Set(peek.map((p) => p.id))
		for (const f of fields) if (!inPeek.has(f.id)) view.sidePeek!.fields!.push({ id: f.id, hidden: !f.primary || undefined })
	}
	// A layout put away (rememberLayout) forgets a property that's gone; new ones join it when it comes back.
	for (const p of Object.values(view.layouts ?? {})) {
		if (!p) continue
		if (p.fields.some((f) => !known.has(f.id))) p.fields = p.fields.filter((f) => known.has(f.id))
		if (p.group && !known.has(p.group.field)) p.group = null
		if (p.subgroup && !known.has(p.subgroup.field)) delete p.subgroup
	}
}

/** Every field in the view's order, with whether it shows (never a page's text settings or tree place, `isUnlisted`: no view shows them). */
export function orderedFields(view: ViewConfig, fields: Field[]): { field: Field; hidden: boolean }[] {
	fields = fields.filter((f) => !isUnlisted(f))
	const byId = new Map(fields.map((f) => [f.id, f]))
	const out = view.fields.flatMap((p) => (byId.has(p.id) ? [{ field: byId.get(p.id)!, hidden: !!p.hidden }] : []))
	for (const f of fields) if (!view.fields.some((p) => p.id === f.id)) out.push({ field: f, hidden: !!(f.pageCover || f.pageIcon) })
	return out
}

/** The fields that show, in order. The primary field always shows, except on cards (hidesTitle). */
export const shownFields = (view: ViewConfig, fields: Field[]) => orderedFields(view, fields).filter((x) => !x.hidden || (x.field.primary && !hidesTitle(view))).map((x) => x.field)

function pref(view: ViewConfig, id: string): FieldPref {
	let p = view.fields.find((x) => x.id === id)
	if (!p) view.fields.push((p = { id }))
	return view.fields.find((x) => x.id === id)!
}

export function setHidden(view: ViewConfig, id: string, hidden: boolean) {
	pref(view, id).hidden = hidden || undefined
}
export function setAllHidden(view: ViewConfig, fields: Field[], hidden: boolean) {
	for (const f of fields) if (!f.primary || hidesTitle(view)) setHidden(view, f.id, hidden)
}
export function setWidth(view: ViewConfig, id: string, width: number | undefined) {
	pref(view, id).width = width === undefined ? undefined : Math.max(MIN_WIDTH, Math.round(width))
}
/** The types whose values can run to several lines. */
export const canWrap = (f: Field) => f.type === 'text' || f.type === 'url' || f.type === 'multi' || f.type === 'ref'
/** Long values wrap (and the row grows) unless the column was told not to. */
export function setWrap(view: ViewConfig, id: string, wrap: boolean) {
	pref(view, id).wrap = wrap ? undefined : false
}
export const wraps = (view: ViewConfig, f: Field) => canWrap(f) && view.fields.find((p) => p.id === f.id)?.wrap !== false

/** Moves field `id` to spot `to` in the view's whole field list (counted with it taken out). */
export function moveField(view: ViewConfig, id: string, to: number) {
	const from = view.fields.findIndex((p) => p.id === id)
	if (from < 0) return
	const [p] = view.fields.splice(from, 1)
	view.fields.splice(Math.max(0, Math.min(to, view.fields.length)), 0, p)
}

/**
 * Moves field `id` to sit before `before` (or last when null), both counted among the shown ones;
 * hidden fields keep their place relative to their neighbours.
 */
export function moveFieldBefore(view: ViewConfig, id: string, before: string | null) {
	if (id === before) return
	const from = view.fields.findIndex((p) => p.id === id)
	if (from < 0) return
	const [p] = view.fields.splice(from, 1)
	const at = before === null ? view.fields.length : view.fields.findIndex((x) => x.id === before)
	view.fields.splice(at < 0 ? view.fields.length : at, 0, p)
}

/** Freezes the shown fields up to and including `id`; freezing the last frozen one again unfreezes to the first. */
export function freezeThrough(view: ViewConfig, fields: Field[], id: string) {
	const i = shownFields(view, fields).findIndex((f) => f.id === id)
	if (i < 0) return
	view.frozen = view.frozen === i + 1 ? 0 : i + 1
}

/** Sorts by `field` alone, or adds it after the others with `add`; the same direction again removes it. */
export function sortBy(view: ViewConfig, field: string, dir: 'asc' | 'desc', add = false) {
	const at = view.sorts.findIndex((s) => s.field === field)
	if (at >= 0 && view.sorts[at].dir === dir && (add || view.sorts.length === 1)) {
		view.sorts.splice(at, 1)
		return
	}
	if (!add) {
		view.sorts = [{ field, dir }]
		return
	}
	if (at >= 0) view.sorts[at].dir = dir
	else view.sorts.push({ field, dir })
}

export const isFilterGroup = (x: FilterItem): x is FilterGroup => 'rules' in x
/** Every rule in a list of filter items, nested groups' rules included. */
export const flatRules = (items: FilterItem[]): FilterRule[] => items.flatMap((x) => (isFilterGroup(x) ? flatRules(x.rules) : [x]))
/** Every rule its reader can set: the filter's, groups' rules included, then the quick filters. */
export const filterRules = (view: ViewConfig) => [...flatRules(view.filters), ...(view.quickFilters ?? [])]
/**
 * How many rules the Filter button counts: every rule in the filter, and each quick filter that
 * narrows the rows (one still waiting for a value is a chip to pick from, not yet a rule).
 */
export const filterCount = (view: ViewConfig, fields: Field[], kinds?: KindDefs) => flatRules(view.filters).length + (view.quickFilters ?? []).filter((r) => ruleApplies(r, fields, kinds)).length
/**
 * Clear: takes the reader's filter away. A quick filter stays as a chip and loses its value, as
 * Notion's do; the view's scope isn't the reader's and stays as it is. Only writes what changes.
 */
export function clearFilters(view: ViewConfig) {
	if (view.filters.length) view.filters = []
	for (const r of view.quickFilters ?? []) if (!isEmpty(r.value ?? null)) r.value = null
}
/** Whether Clear would change anything: a rule in the filter, or a quick filter holding a value. */
export const canClearFilters = (view: ViewConfig) => view.filters.length > 0 || !!view.quickFilters?.some((r) => !isEmpty(r.value ?? null))
/** Every rule in the view's scope (ViewConfig.scope), groups' rules included. */
export const scopeRules = (view: ViewConfig) => flatRules(view.scope ?? [])
/** The scope's rules every row must match on their own: the top-level ones and those of "all" groups (a group of one item counts, whatever its match). */
const required = (items: FilterItem[]): FilterRule[] => items.flatMap((x) => (!isFilterGroup(x) ? [x] : x.match === 'all' || x.rules.length === 1 ? required(x.rules) : []))
/** The tests that say what a value is, so a row can be given it: "is", "contains", "=", and a checkbox's "is checked". */
const SETS = new Set(['is', 'contains', '=', 'checked'])
/**
 * The values the view's scope fixes, by field: what a row must hold to be in it, where one rule
 * says so on its own ("Project is X", "Done is checked"). Not a rule inside an "any" group, one
 * that only bounds the value ("Due is before…") or one whose value is a name the test reads
 * (FilterOp.argChoices). Each value is checked against the rule's own test.
 */
export function scopeFixes(view: ViewConfig, fields: Field[], kinds?: KindDefs): { field: string; value: Value }[] {
	return fixesOf(withThisPage(view.scope ?? [], view.page), fields, kinds)
}
/**
 * The values a list of items fixes, by field (scopeFixes): what a row must hold to match it, where
 * one rule says so on its own. A This Page value with no page to stand for fixes nothing.
 */
function fixesOf(items: FilterItem[], fields: Field[], kinds?: KindDefs): { field: string; value: Value }[] {
	const out = new Map<string, Value>()
	for (const r of required(items)) {
		if (hasThisPage(r.value)) continue
		const f = fields.find((x) => x.id === r.field)
		const op = f && typeOf(f, kinds).ops.find((o) => o.id === r.op)
		// A ref's "name contains" names no one thing; its "is" does (the scope holds the thing's id).
		// A rule through a relation tests the related rows, so it fixes nothing on this one.
		if (!f || !op || r.through || !SETS.has(op.id) || out.has(f.id) || (f.type === 'ref' && op.id !== 'is')) continue
		// A rule that picked several options or things, or a group of options, names no one value:
		// one picked is the same as that one.
		const picked = Array.isArray(r.value) ? r.value : null
		if (picked && picked.length > 1) continue
		const arg = picked ? (picked[0] ?? null) : (r.value ?? null)
		if (typeof arg === 'string' && op.arg === 'choice' && arg.startsWith(GROUP_ARG)) continue
		let value: Value
		if (!op.arg) value = true
		else if (isEmpty(arg) || op.argChoices?.some((c) => c.value === arg)) continue
		else value = (f.type === 'multi' || (f.type === 'ref' && !!f.many)) && !Array.isArray(arg) ? [String(arg)] : arg
		if (op.test(value, arg, f)) out.set(f.id, value)
	}
	return [...out].map(([field, value]) => ({ field, value }))
}
/** The values a new row takes from the view's scope, so it shows in the view it was added to: scopeFixes, less the fields that can't be written. */
export const scopeValues = (view: ViewConfig, fields: Field[], kinds?: KindDefs) => scopeFixes(view, fields, kinds).filter((v) => !fields.find((f) => f.id === v.field)?.readOnly)
/**
 * The values a new row starts with: each choice or multi-choice field's default option
 * (Field.defaultOption) that is still one of its options, leaving out fields that can't be
 * written. The views give a row they add these, then the view's scope over them (scopeValues);
 * an app that adds rows itself can give them these too.
 */
export function defaultValues(fields: Field[]): { field: string; value: Value }[] {
	return fields.flatMap((f) => {
		const id = f.defaultOption
		if (!id || f.readOnly || (f.type !== 'choice' && f.type !== 'multi') || !f.options?.some((o) => o.id === id)) return []
		return [{ field: f.id, value: f.type === 'multi' ? [id] : id }]
	})
}
/**
 * The values the reader's own filter fixes, as Notion gives a row added to a filtered view: each rule
 * of the filter a row must match on its own (a filter matching "all", or one item; the top-level
 * rules and those of "all" groups) that names one value ("Project is This Page", "Status is Done").
 * This Page values stand for the view's page; less the fields that can't be written.
 */
export function filterValues(view: ViewConfig, fields: Field[], kinds?: KindDefs): { field: string; value: Value }[] {
	const items = view.match === 'all' || view.filters.length === 1 ? view.filters : []
	return fixesOf(withThisPage(items, view.page), fields, kinds).filter((v) => !fields.find((f) => f.id === v.field)?.readOnly)
}
/** What a row the view adds starts with: the fields' defaults (defaultValues), the values its filter fixes over them (filterValues), then the scope's (scopeValues). */
export function newRowValues(view: ViewConfig, fields: Field[], kinds?: KindDefs): { field: string; value: Value }[] {
	const scoped = scopeValues(view, fields, kinds)
	const filtered = filterValues(view, fields, kinds).filter((v) => !scoped.some((s) => s.field === v.field))
	const set = [...filtered, ...scoped]
	return [...defaultValues(fields).filter((d) => !set.some((v) => v.field === d.field)), ...set]
}

/**
 * Notion's "This page": a relation rule's value that stands for the page the view sits on
 * (ViewConfig.page), not for one row, so one view serves every page of a database (a project page's
 * Tasks tab: "Project contains This Page"). Kept as this string, which no thing's id can be (ids are
 * `kind:id`); the views put the page in its place when they ask for rows (withThisPage). The filter
 * editor offers it first where the view has a page.
 */
export const THIS_PAGE = '@this-page'
/** How This Page reads in the filter editor and its chips. */
export const THIS_PAGE_LABEL = 'This Page'
/** Whether a rule's value is, or holds, This Page. */
export const hasThisPage = (v: Value | undefined): boolean => v === THIS_PAGE || (Array.isArray(v) && (v as unknown[]).includes(THIS_PAGE))
/**
 * Filter items with This Page as the page (`kind:id`), as the rows are asked for. Without a page
 * they stay as they are: no row holds This Page itself, so "contains This Page" matches nothing (and
 * "does not contain" everything). The items given are left alone; unchanged ones come back as they were.
 */
export function withThisPage<T extends FilterItem>(items: T[], page: string | undefined): T[] {
	if (!page || !items.some(holdsThisPage)) return items
	return items.map((x): T => {
		if (isFilterGroup(x)) return (holdsThisPage(x) ? { ...x, rules: withThisPage(x.rules, page) } : x) as T
		if (!hasThisPage(x.value)) return x
		const v = x.value
		return { ...x, value: Array.isArray(v) ? [...new Set((v as string[]).map((id) => (id === THIS_PAGE ? page : id)))] : page } as T
	})
}
const holdsThisPage = (x: FilterItem): boolean => (isFilterGroup(x) ? x.rules.some(holdsThisPage) : hasThisPage(x.value))
/** The view as its rows are asked for: This Page in its filter, scope and quick filters as the view's page (withThisPage). The same view when there's nothing to put in. */
export function viewForPage(view: ViewConfig): ViewConfig {
	const page = view.page
	if (!page) return view
	const filters = withThisPage(view.filters, page)
	const scope = view.scope && withThisPage(view.scope, page)
	const quickFilters = view.quickFilters && withThisPage(view.quickFilters, page)
	if (filters === view.filters && scope === view.scope && quickFilters === view.quickFilters) return view
	return { ...view, filters, ...(scope ? { scope } : {}), ...(quickFilters ? { quickFilters } : {}) }
}
/**
 * The reader's rules that say which page the view is about: those of its filter a row must match on
 * their own (as filterValues reads them) whose value is This Page. The views treat what they leave
 * out as they treat the scope's ("Nothing here yet", Add row), not as rows the reader filtered away.
 */
export function thisPageRules(view: ViewConfig): FilterRule[] {
	if (!view.page) return []
	const items = view.match === 'all' || view.filters.length === 1 ? view.filters : []
	return required(items).filter((r) => !r.through && hasThisPage(r.value))
}
/** Every list of items in the filter: the view's own and each group's, nested ones included. */
const filterLists = (items: FilterItem[]): FilterItem[][] => [items, ...items.filter(isFilterGroup).flatMap((g) => filterLists(g.rules))]

/**
 * Whether a rule narrows the rows: its field is still there and, if its test takes a value, one is
 * set. A rule still waiting for its value is left out of the query (runQuery), not counted as a match.
 */
export function ruleApplies(rule: FilterRule, fields: Field[], kinds?: KindDefs, related?: RelatedLookup): boolean {
	const f = fields.find((x) => x.id === rule.field)
	if (!f) return false
	if (rule.through) {
		const t = throughField(f, rule.through, related)
		if (!t) return false
		const op = typeOf(t.field, t.kinds).ops.find((o) => o.id === rule.op)
		return !!op && (!op.arg || !isEmpty(rule.value ?? null))
	}
	const op = typeOf(f, kinds).ops.find((o) => o.id === rule.op)
	return !op?.arg || !isEmpty(rule.value ?? null)
}

/** The fields (and field kinds) of one kind's rows, for a rule through a relation (FilterRule.through). */
export type RelatedLookup = (kind: string) => { fields: Field[]; kinds?: KindDefs } | null | undefined
/**
 * The field a rule through a relation tests: `through` on the rows `ref` points at, in the first of
 * its kinds that has it. `related` says what a kind's rows hold; left out, the app's ref resolver's
 * (RefResolver.related). Null when `ref` isn't a relation or no kind it points at has the field.
 */
export function throughField(ref: Field, through: string, related?: RelatedLookup): { kind: string; field: Field; kinds?: KindDefs } | null {
	if (ref.type !== 'ref') return null
	const look: RelatedLookup = related ?? ((k) => refResolver()?.related?.(k))
	for (const kind of ref.refKinds ?? []) {
		const r = look(kind)
		const field = r?.fields.find((x) => x.id === through)
		if (field) return { kind, field, kinds: r?.kinds }
	}
	return null
}

/** Rules just added that should open their value picker (or focus their value field) once they show. */
export const freshRules = new Set<string>()

/**
 * A rule on `f` with the type's first test and no value yet, as Notion starts one: a rule with
 * no value doesn't filter (runQuery), so adding one changes nothing until a value is picked.
 */
export function newRule(f: Field, kinds?: KindDefs): FilterRule {
	const op = typeOf(f, kinds).ops[0]
	const rule: FilterRule = { id: newId('filter'), field: f.id, op: op.id, value: null }
	if (op.arg) freshRules.add(rule.id)
	return rule
}

/** Adds a rule on `f` to the view's filter, or to one of its groups. */
export function addFilter(view: ViewConfig, f: Field, into?: FilterGroup, kinds?: KindDefs): FilterRule {
	const list = into ? into.rules : view.filters
	list.push(newRule(f, kinds))
	return list[list.length - 1] as FilterRule
}

/**
 * Adds the view's advanced filter (Notion's): a group at the top level, matching all of its rules,
 * starting with one on `f`. The filter bar shows it as one chip counting its rules, beside the
 * simple filters (the top-level rules, each a chip of its own).
 */
export function addAdvancedFilter(view: ViewConfig, f: Field, kinds?: KindDefs): FilterGroup {
	view.filters.push({ id: newId('group'), match: 'all', rules: [newRule(f, kinds)] })
	return view.filters[view.filters.length - 1] as FilterGroup
}

/** Adds a group holding one rule on `f`, to the view's filter or inside one of its groups; it matches the other way from the level above (any under all). */
export function addFilterGroup(view: ViewConfig, f: Field, into?: FilterGroup, kinds?: KindDefs): FilterGroup {
	const list = into ? into.rules : view.filters
	const above = into ? into.match : view.match
	list.push({ id: newId('group'), match: above === 'all' ? 'any' : 'all', rules: [newRule(f, kinds)] })
	return list[list.length - 1] as FilterGroup
}

/** Removes a rule or a group by id, at any depth; a group left with no rules goes too. A quick filter goes by its id as well (the app's call: the reader's × only empties it). */
export function removeFilter(view: ViewConfig, id: string) {
	const has = (items: FilterItem[]): boolean => items.some((x) => x.id === id || (isFilterGroup(x) && has(x.rules)))
	const drop = (items: FilterItem[]): FilterItem[] =>
		items.flatMap<FilterItem>((x) => {
			if (x.id === id) return []
			if (!isFilterGroup(x) || !has(x.rules)) return [x]
			const rules = drop(x.rules)
			return rules.length ? [{ ...x, rules }] : []
		})
	view.filters = drop(view.filters)
	if (view.quickFilters?.some((r) => r.id === id)) view.quickFilters = view.quickFilters.filter((r) => r.id !== id)
}

/** Puts a top-level rule into a new group of its own, where it stood; the group matches the other way from the level above. */
export function groupFilter(view: ViewConfig, id: string) {
	const i = view.filters.findIndex((x) => x.id === id)
	const r = view.filters[i]
	if (i < 0 || isFilterGroup(r)) return
	view.filters.splice(i, 1, { id: newId('group'), match: view.match === 'all' ? 'any' : 'all', rules: [{ ...r }] })
}

/** Turns a group of one rule (or of one group) back into that item, where the group stood, at any depth. */
export function ungroupFilter(view: ViewConfig, id: string) {
	for (const list of filterLists(view.filters)) {
		const i = list.findIndex((x) => x.id === id)
		if (i < 0) continue
		const g = list[i]
		if (isFilterGroup(g) && g.rules.length === 1) list.splice(i, 1, { ...g.rules[0] })
		return
	}
}

/** A copy of a rule just after it, in the same list, at any depth. */
export function duplicateFilter(view: ViewConfig, id: string) {
	for (const list of filterLists(view.filters)) {
		const i = list.findIndex((x) => x.id === id)
		if (i >= 0 && !isFilterGroup(list[i])) {
			list.splice(i + 1, 0, { ...(list[i] as FilterRule), id: newId('filter') })
			return
		}
	}
}

/** Moves a sort to just before `before` (the end when null). */
export function moveSortBefore(view: ViewConfig, field: string, before: string | null) {
	const s = view.sorts.find((x) => x.field === field)
	if (!s || field === before) return
	const rest = view.sorts.filter((x) => x !== s)
	const at = before === null ? rest.length : rest.findIndex((x) => x.field === before)
	rest.splice(at < 0 ? rest.length : at, 0, s)
	view.sorts = rest
}

/** Replaces this view's filters (its match and quick filters too) with a copy of another view's, each rule and group with its own new id. Each view keeps its own scope. */
export function copyFilters(view: ViewConfig, from: ViewConfig) {
	const rule = (r: FilterRule): FilterRule => ({ ...r, id: newId('filter'), value: Array.isArray(r.value) ? [...r.value] : r.value })
	const copy = (x: FilterItem): FilterItem => (isFilterGroup(x) ? { id: newId('group'), match: x.match, rules: x.rules.map(copy) } : rule(x))
	view.filters = from.filters.map(copy)
	view.match = from.match
	if (from.quickFilters?.length) view.quickFilters = from.quickFilters.map(rule)
	else if (view.quickFilters) delete view.quickFilters
}

/** Replaces this view's sorts with a copy of another view's. */
export function copySorts(view: ViewConfig, from: ViewConfig) {
	view.sorts = from.sorts.map((s) => ({ ...s }))
}

/** Whether an order can change as rows change (so the view holds it still while you work). */
export const orderMoves = (o: GroupOrder | undefined) => o?.by === 'count' || o?.by === 'summary'

/** Moves a group to just before `before` (the end when null), switching the view to a manual order of `keys` (the groups as shown). */
export function moveGroupBefore(view: ViewConfig, keys: string[], key: string, before: string | null) {
	if (!view.group || key === before) return
	const rest = keys.filter((k) => k !== key)
	const at = before === null ? rest.length : rest.indexOf(before)
	rest.splice(at < 0 ? rest.length : at, 0, key)
	view.group.order = { by: 'manual', keys: rest }
}

export function groupBy(view: ViewConfig, f: Field | null) {
	// An order by name, count or a summary carries over to the new property; a manual one belongs to the old groups.
	const keep = view.group?.order && view.group.order.by !== 'manual' ? view.group.order : undefined
	view.group = f && groupable(f) ? { field: f.id, collapsed: [], ...(keep ? { order: keep } : {}) } : null
}
/** Folds or unfolds a board's sub-group (ViewConfig.subgroup), saved with the view. */
export function toggleSubgroup(view: ViewConfig, key: string) {
	if (!view.subgroup) return
	const c = view.subgroup.collapsed
	view.subgroup.collapsed = c.includes(key) ? c.filter((k) => k !== key) : [...c, key]
}
export function toggleGroup(view: ViewConfig, key: string) {
	if (!view.group) return
	const c = view.group.collapsed
	view.group.collapsed = c.includes(key) ? c.filter((k) => k !== key) : [...c, key]
}

export function hideRows(view: ViewConfig, ids: string[]) {
	view.hiddenRows = [...new Set([...view.hiddenRows, ...ids])]
}
export function unhideRows(view: ViewConfig, ids: string[]) {
	const out = new Set(ids)
	view.hiddenRows = view.hiddenRows.filter((id) => !out.has(id))
	if (!view.hiddenRows.length) view.showHidden = false
}

/** Whether the view changes what shows (so "reset" and badges have something to say). */
export const isQueried = (view: ViewConfig) => !!(view.sorts.length || canClearFilters(view) || view.group || view.search.trim())

/** An app's own words for what a view shows, one and many (`['note', 'notes']`), lowercase (ViewHost's `nouns`). */
export interface ViewNouns {
	/** A row: "New note above", "Hide 2 notes", "No notes match these filters". */
	row?: readonly [one: string, many: string]
	/** A property: "Edit detail", "Details". */
	property?: readonly [one: string, many: string]
}
const capital = (w: string) => w.charAt(0).toUpperCase() + w.slice(1)
/** "a note", "an entry": a word with its article. */
const withArticle = (w: string) => `${/^[aeiou]/i.test(w) ? 'an' : 'a'} ${w}`
/** The words a view's menus, buttons and messages use: the app's (ViewNouns) where it gave them, else the kit's. `item` is the layout's word for a row (rowNoun). */
export function viewWords(kind: ViewKind, nouns?: ViewNouns | null) {
	const [row, rows] = nouns?.row ?? ['row', 'rows']
	const [item, items] = nouns?.row ?? [rowNoun(kind), `${rowNoun(kind)}s`]
	const [property, properties] = nouns?.property ?? ['property', 'properties']
	return { row, rows, Row: capital(row), Rows: capital(rows), aRow: withArticle(row), item, items, property, properties, Property: capital(property), Properties: capital(properties), aProperty: withArticle(property) }
}

/** What one row is called in a layout, as Notion, Trello and Linear say it: a card on a board, a row in a table, an item in a list, gallery or calendar. */
export function rowNoun(kind: ViewKind): 'card' | 'row' | 'item' {
	return kind === 'board' ? 'card' : kind === 'table' ? 'row' : 'item'
}
/** `n` rows in a layout's word: "a card", "an item", "3 rows". */
export function rowsSaid(kind: ViewKind, n: number, nouns?: ViewNouns | null): string {
	const { item, items } = viewWords(kind, nouns)
	return n === 1 ? withArticle(item) : `${n.toLocaleString()} ${items}`
}
