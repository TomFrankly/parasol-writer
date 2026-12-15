/**
 * A page layout (Notion's Customize layout): how every page of a database looks. One layout for
 * every page of the database: the app keeps it with the database (Flybase on its server).
 *
 * - Tabs, under the title and properties: the page's own text (the Content tab, always one) and
 *   relations shown as a data view of the rows related to the page (a project's Tasks). One tab is
 *   the default.
 * - Property groups, under the title and above the tabs: a horizontal `row` of properties (label
 *   over value, scrolling sideways when they don't fit), or one property on its own (a `module`,
 *   Notion's word for a property split out of the property list). A property in a group isn't in
 *   the properties list too.
 * - The properties list (the rest): a toggle at the top of the page (`page`, as without a layout)
 *   or a tab of the app's right pane (`panel`).
 * - Hidden properties (`hidden`): on no page, in neither a group nor the list. Only the layout
 *   hides them: their values stay, and views, filters and search still have them.
 *
 * A relation tab's view (`view`, the views' ViewConfig) is one for every page. A tab is added with a
 * filter that says which rows it shows, "<the other end> contains This Page" (`thisPageRule`,
 * Notion's "This page"): one value for every page, which each page reads as itself (the view's
 * `page`), so a row added in it is related to the page. It's an ordinary filter the reader sees,
 * changes or takes away. A tab kept before This Page (no `pageFilter` mark on its view) showed the
 * rows related to the page without a filter to show for it; it reads as if that rule came first
 * (`tabViewSettings`), and keeps it once its view is saved again. Only two-way relations make tabs.
 *
 * Pure functions over plain data: no Svelte, no DOM. The parts that draw it are PageTabs (the tab
 * strip), PageTabsBody (the tabs and what's under them), and while a layout is being changed (Customize
 * layout, edited in place on a page) LayoutBar, LayoutTabsBar and LayoutProperties.
 */
import type { Field } from '../core/model'
import { flatRules, THIS_PAGE, type FilterItem, type FilterRule, type ViewConfig } from '../core/view'

/** One tab: the page's text (`content`) or a relation property's rows (`relation`). */
export type PageTab = {
	id: string
	kind: 'content' | 'relation'
	/** A relation tab's property (a two-way `ref` of the database). */
	field?: string
	/** Left out: the property's name ("Content" for the content tab). */
	name?: string
	icon?: string
	/**
	 * Not shown. Earlier layouts could hide a tab; there's no Hide tab any more, but a layout that
	 * has one still reads: the tab isn't shown, and Add tab offers to show it again.
	 */
	hidden?: boolean
	/** A relation tab's view settings (ViewConfig as JSON, no scope): one for every page. */
	view?: Record<string, unknown>
}
/** A property group under the title: a horizontal row, or one property on its own (`module`). Left without a name, it shows none. */
export type PropertyGroup = { id: string; kind: 'row' | 'module'; name?: string; fields: string[] }
/** Where the properties list goes: a toggle at the top of the page, or a tab of the right pane. */
export type PropertiesAt = 'page' | 'panel'
export type PageLayout = { tabs: PageTab[]; default?: string; properties?: PropertiesAt; groups?: PropertyGroup[]; hidden?: string[] }

export const CONTENT_TAB = 'content'
/** The most tabs a layout holds. */
export const MAX_TABS = 20
/** The most property groups, and properties in one row. */
export const MAX_GROUPS = 20
export const MAX_GROUP_FIELDS = 30
/** The most hidden properties. */
export const MAX_HIDDEN = 500
/** The original page layout: the page's text, no tabs (what a database without a layout has). */
export const originalLayout = (): PageLayout => ({ tabs: [{ id: CONTENT_TAB, kind: 'content' }] })

/** A tab as a page shows it: its name and icon worked out, a relation's property found. */
export type ShownTab = { id: string; kind: 'content' | 'relation'; name: string; icon: string; field?: Field }

/** A relation that can be a tab: two-way (the other end is what the tab's view is scoped by). */
export const canBeTab = (f: Field) => f.type === 'ref' && !!f.reverse

/**
 * The tabs a page shows, in order: not hidden, and a relation only while its property is still a
 * two-way relation and the reader can open what it points at (`canOpen`; a tab to a database they
 * can't see isn't there for them). `iconOf` gives a relation tab's icon when the tab has none of
 * its own (its database's).
 */
export function shownTabs(layout: PageLayout | null | undefined, fields: Field[], o: { canOpen?: (f: Field) => boolean; iconOf?: (f: Field) => string | undefined } = {}): ShownTab[] {
	const out: ShownTab[] = []
	for (const t of (layout ?? originalLayout()).tabs) {
		if (t.hidden) continue
		if (t.kind === 'content') {
			out.push({ id: t.id, kind: 'content', name: t.name || 'Content', icon: t.icon || 'lucide:file-text' })
			continue
		}
		const f = fields.find((x) => x.id === t.field)
		if (!f || !canBeTab(f) || (o.canOpen && !o.canOpen(f))) continue
		out.push({ id: t.id, kind: 'relation', name: t.name || f.name, icon: t.icon || o.iconOf?.(f) || 'lucide:arrow-up-right', field: f })
	}
	// The content tab can't be hidden away for good: with nothing else shown, it is the page.
	if (!out.some((t) => t.kind === 'content')) out.unshift({ id: CONTENT_TAB, kind: 'content', name: 'Content', icon: 'lucide:file-text' })
	return out
}

/** Whether a page shows a tab strip: more than the Content tab. With only it, pages look as they always did. */
export const hasTabs = (tabs: ShownTab[]) => tabs.length > 1

/** The tab a page opens on: the one this person picked last (if it's still there), else the layout's default, else the first. */
export function currentTab(tabs: ShownTab[], picked: string | null | undefined, layout: PageLayout | null | undefined): string {
	if (picked && tabs.some((t) => t.id === picked)) return picked
	if (layout?.default && tabs.some((t) => t.id === layout.default)) return layout.default
	return tabs[0]?.id ?? CONTENT_TAB
}

/**
 * The relation of a tab's database that points back at the page's (what its This Page rule tests):
 * the other end of the tab's relation, while `related` (the tab database's properties, when known)
 * still has it; else the first relation in `related` to `kind` (the page's rows' kind); else none.
 */
export function pageRelation(field: Field, related: Field[] = [], kind?: string): string | null {
	const back = field.reverse?.id
	if (back && (!related.length || related.some((f) => f.id === back && f.type === 'ref'))) return back
	return (kind && related.find((f) => f.type === 'ref' && f.refKinds?.includes(kind))?.id) || null
}
/** A tab's first filter: its database's relation back to the page contains This Page. */
export const thisPageRule = (back: string, id = 'this-page'): FilterRule => ({ id, field: back, op: 'is', value: THIS_PAGE })
/** The mark on a tab's kept view that its filter says which rows it shows (see the top of this file). */
export const PAGE_FILTER = 'pageFilter'
/**
 * A tab's kept view as it reads now: one kept before This Page (no `pageFilter` mark) gets the rule
 * its tab stood for, first (with an "any" filter of several rules, those become one group after it,
 * so the tab shows what it did). Left out (no view yet), it stays so: the tab's first view has it.
 */
export function tabViewSettings(view: Record<string, unknown> | undefined, field: Field): Record<string, unknown> | undefined {
	if (!view || view[PAGE_FILTER]) return view
	const back = field.reverse?.id
	if (!back) return { ...view, [PAGE_FILTER]: true }
	const filters = Array.isArray(view.filters) ? (view.filters as FilterItem[]) : []
	const taken = new Set(flatRules(filters).map((r) => r.id).concat(filters.map((x) => x.id)))
	let id = 'this-page'
	for (let i = 2; taken.has(id); i++) id = `this-page-${i}`
	const rule = thisPageRule(back, id)
	const any = view.match === 'any' && filters.length > 1
	return { ...view, [PAGE_FILTER]: true, match: 'all', filters: any ? [rule, { id: `${id}-view`, match: 'any', rules: filters }] : [rule, ...filters] }
}

/** Tabs an earlier layout hid (there's no Hide tab any more): Add tab offers to show them again. */
export const hiddenTabs = (layout: PageLayout) => layout.tabs.filter((t) => t.hidden)

/** The relations not yet a tab, for Add tab. */
export const tabCandidates = (layout: PageLayout, fields: Field[]) => fields.filter((f) => canBeTab(f) && !layout.tabs.some((t) => t.kind === 'relation' && t.field === f.id))

/** A tab id not in the layout yet, from the property's id. */
function freeId(layout: PageLayout, base: string): string {
	const taken = new Set(layout.tabs.map((t) => t.id))
	const clean = base.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 56) || 'tab'
	if (!taken.has(clean)) return clean
	for (let i = 2; ; i++) if (!taken.has(`${clean}-${i}`)) return `${clean}-${i}`
}

// Each edit below returns the new layout (the one given is left alone), so a draft can be swapped whole.

/** Adds a relation's tab at the end; `view` its first view settings. */
export function addTab(layout: PageLayout, field: Field, view?: ViewConfig | Record<string, unknown>): { layout: PageLayout; id: string } {
	const id = freeId(layout, field.id)
	const tab: PageTab = { id, kind: 'relation', field: field.id, ...(view ? { view: { ...(view as Record<string, unknown>) } } : {}) }
	return { layout: { ...layout, tabs: [...layout.tabs, tab] }, id }
}
/** Takes a relation's tab out (never the content tab); the default goes back to the first tab if it was this one. */
export function removeTab(layout: PageLayout, id: string): PageLayout {
	const t = layout.tabs.find((x) => x.id === id)
	if (!t || t.kind === 'content') return layout
	const { default: d, ...rest } = layout
	return { ...rest, ...(d && d !== id ? { default: d } : {}), tabs: layout.tabs.filter((x) => x.id !== id) }
}
/** Moves a tab to `to` (its index after the move). */
export function moveTab(layout: PageLayout, id: string, to: number): PageLayout {
	const from = layout.tabs.findIndex((x) => x.id === id)
	if (from < 0) return layout
	const tabs = [...layout.tabs]
	const [t] = tabs.splice(from, 1)
	tabs.splice(Math.max(0, Math.min(tabs.length, to)), 0, t)
	return { ...layout, tabs }
}
/** Moves a tab to just before another (`before`), or to the end (null): a drop among the tabs a page shows, which may leave some of the layout's out. */
export function moveTabBefore(layout: PageLayout, id: string, before: string | null): PageLayout {
	if (id === before || !layout.tabs.some((t) => t.id === id)) return layout
	const rest = layout.tabs.filter((t) => t.id !== id)
	const at = before ? rest.findIndex((t) => t.id === before) : -1
	return moveTab(layout, id, at < 0 ? rest.length : at)
}
/** Changes a tab's name, icon, hidden or view (undefined or '' takes the name or icon back to the default). */
export function editTab(layout: PageLayout, id: string, patch: Partial<Pick<PageTab, 'name' | 'icon' | 'hidden' | 'view'>>): PageLayout {
	return {
		...layout,
		tabs: layout.tabs.map((t) => {
			if (t.id !== id) return t
			const next: PageTab = { ...t, ...patch }
			for (const k of ['name', 'icon', 'hidden', 'view'] as const) if (next[k] === undefined || next[k] === '' || next[k] === false) delete next[k]
			return next
		}),
	}
}
/** Makes a tab the one pages open on (the first tab: no default kept). */
export function setDefaultTab(layout: PageLayout, id: string): PageLayout {
	const { default: _d, ...rest } = layout
	return layout.tabs[0]?.id === id || !layout.tabs.some((t) => t.id === id) ? rest : { ...rest, default: id }
}
/** The tab pages open on. */
export const defaultTab = (layout: PageLayout) => (layout.default && layout.tabs.some((t) => t.id === layout.default) ? layout.default : (layout.tabs[0]?.id ?? CONTENT_TAB))

/** Where the properties list goes (`page` unless set). */
export const propertiesAt = (layout: PageLayout | null | undefined): PropertiesAt => layout?.properties ?? 'page'
export function setPropertiesAt(layout: PageLayout, at: PropertiesAt): PageLayout {
	const { properties: _p, ...rest } = layout
	return at === 'panel' ? { ...rest, properties: 'panel' } : rest
}

/** A group as a page shows it: its properties that are still there. */
export type ShownGroup = { id: string; kind: 'row' | 'module'; name?: string; fields: Field[] }
/** The property groups a page shows, in order: each with the properties it still has (an empty one isn't shown). */
export function shownGroups(layout: PageLayout | null | undefined, fields: Field[]): ShownGroup[] {
	const hidden = hiddenIds(layout)
	return (layout?.groups ?? []).flatMap((g) => {
		const fs = g.fields.flatMap((id) => (hidden.has(id) ? [] : fields.filter((f) => f.id === id)))
		return fs.length ? [{ id: g.id, kind: g.kind, ...(g.name ? { name: g.name } : {}), fields: fs }] : []
	})
}
/** The properties in a group (so not in the properties list). */
export const groupedIds = (layout: PageLayout | null | undefined) => new Set((layout?.groups ?? []).flatMap((g) => g.fields))
/** The properties hidden from pages. */
export const hiddenIds = (layout: PageLayout | null | undefined) => new Set(layout?.hidden ?? [])
/** The properties list: the fields given, less those in a group and those hidden. */
export const listedFields = (layout: PageLayout | null | undefined, fields: Field[]) => {
	const out = new Set([...groupedIds(layout), ...hiddenIds(layout)])
	return out.size ? fields.filter((f) => !out.has(f.id)) : fields
}
/** The fields given that are hidden, in their order. */
export const hiddenFields = (layout: PageLayout | null | undefined, fields: Field[]) => {
	const hidden = hiddenIds(layout)
	return hidden.size ? fields.filter((f) => hidden.has(f.id)) : []
}

function freeGroupId(layout: PageLayout): string {
	const taken = new Set((layout.groups ?? []).map((g) => g.id))
	for (let i = 1; ; i++) if (!taken.has(`g${i}`)) return `g${i}`
}
const withGroups = (layout: PageLayout, groups: PropertyGroup[]): PageLayout => {
	const { groups: _g, ...rest } = layout
	return groups.length ? { ...rest, groups } : rest
}
const withHidden = (layout: PageLayout, hidden: string[]): PageLayout => {
	const { hidden: _h, ...rest } = layout
	return hidden.length ? { ...rest, hidden } : rest
}
/** Shown again: a property put in a group or back in the list is no longer hidden. */
const unhide = (layout: PageLayout, field: string): PageLayout => (layout.hidden?.includes(field) ? withHidden(layout, layout.hidden.filter((f) => f !== field)) : layout)
/** Takes a property out of every group (it goes back to the properties list); a module left empty goes. */
function ungroup(groups: PropertyGroup[], field: string): PropertyGroup[] {
	return groups.flatMap((g) => {
		if (!g.fields.includes(field)) return [g]
		const fields = g.fields.filter((f) => f !== field)
		return g.kind === 'module' && !fields.length ? [] : [{ ...g, fields }]
	})
}

/** Adds an empty horizontal group at the end (or with `fields`, taken out of where they were). */
export function addGroup(layout: PageLayout, o: { name?: string; fields?: string[] } = {}): { layout: PageLayout; id: string } {
	const id = freeGroupId(layout)
	for (const f of o.fields ?? []) layout = unhide(layout, f)
	let groups = layout.groups ?? []
	for (const f of o.fields ?? []) groups = ungroup(groups, f)
	const g: PropertyGroup = { id, kind: 'row', ...(o.name?.trim() ? { name: o.name.trim() } : {}), fields: (o.fields ?? []).slice(0, MAX_GROUP_FIELDS) }
	return { layout: withGroups(layout, [...groups, g].slice(0, MAX_GROUPS)), id }
}
/** Splits a property out into a module of its own (Notion's), at the end of the groups. */
export function splitOut(layout: PageLayout, field: string): { layout: PageLayout; id: string } {
	const id = freeGroupId(layout)
	const groups = ungroup(layout.groups ?? [], field)
	if (groups.length >= MAX_GROUPS) return { layout, id: '' }
	return { layout: withGroups(unhide(layout, field), [...groups, { id, kind: 'module', fields: [field] }]), id }
}
export function renameGroup(layout: PageLayout, id: string, name: string): PageLayout {
	return withGroups(
		layout,
		(layout.groups ?? []).map((g) => {
			if (g.id !== id) return g
			const { name: _n, ...rest } = g
			return name.trim() ? { ...rest, name: name.trim().slice(0, 200) } : rest
		}),
	)
}
/** Deletes a group; its properties go back to the properties list. */
export const removeGroup = (layout: PageLayout, id: string) => withGroups(layout, (layout.groups ?? []).filter((g) => g.id !== id))
/** Moves a group to `to` (its index after the move). */
export function moveGroup(layout: PageLayout, id: string, to: number): PageLayout {
	const groups = [...(layout.groups ?? [])]
	const from = groups.findIndex((g) => g.id === id)
	if (from < 0) return layout
	const [g] = groups.splice(from, 1)
	groups.splice(Math.max(0, Math.min(groups.length, to)), 0, g)
	return withGroups(layout, groups)
}
/**
 * Moves a property into a group at `index` (its place after the move; the end when left out), out
 * of wherever it was; `group` null puts it back in the properties list. A module holds one property:
 * moved into one, the property takes its place and the one there goes back to the list. A row at
 * its most properties takes no more.
 */
export function moveField(layout: PageLayout, field: string, group: string | null, index?: number): PageLayout {
	const target = group ? (layout.groups ?? []).find((g) => g.id === group) : null
	if (group && !target) return layout
	if (target?.kind === 'row' && !target.fields.includes(field) && target.fields.length >= MAX_GROUP_FIELDS) return layout
	layout = unhide(layout, field)
	let groups = (layout.groups ?? []).map((g) => (g.id === group ? g : { ...g, fields: g.fields.filter((f) => f !== field) }))
	groups = groups.flatMap((g) => {
		if (g.id !== group) return g.kind === 'module' && !g.fields.length ? [] : [g]
		if (g.kind === 'module') return [{ ...g, fields: [field] }]
		const rest = g.fields.filter((f) => f !== field)
		const at = index === undefined ? rest.length : Math.max(0, Math.min(rest.length, index))
		return [{ ...g, fields: [...rest.slice(0, at), field, ...rest.slice(at)] }]
	})
	return withGroups(layout, groups)
}

/** Hides a property from every page (out of its group too), or shows it again in the properties list. */
export function hideField(layout: PageLayout, field: string, hide = true): PageLayout {
	if (!hide) return unhide(layout, field)
	if (layout.hidden?.includes(field) || (layout.hidden?.length ?? 0) >= MAX_HIDDEN) return layout
	return withHidden(withGroups(layout, ungroup(layout.groups ?? [], field)), [...(layout.hidden ?? []), field])
}

/**
 * Where a dragged property lands (or a property menu's Move to sends it): a group at an index (a
 * section takes it in place of its own), a new group, a new section, the properties list, or the
 * hidden properties.
 */
export type PropertyDrop = { to: 'group'; group: string; index?: number } | { to: 'new-group' } | { to: 'section' } | { to: 'list' } | { to: 'hidden' }
/** Puts a property where it was dropped. */
export function dropProperty(layout: PageLayout, field: string, drop: PropertyDrop): PageLayout {
	switch (drop.to) {
		case 'group':
			return moveField(layout, field, drop.group, drop.index)
		case 'new-group':
			return addGroup(layout, { fields: [field] }).layout
		case 'section':
			return splitOut(layout, field).layout
		case 'list':
			return moveField(layout, field, null)
		case 'hidden':
			return hideField(layout, field)
	}
}
/** Where a property is now: its group's id, `list`, or `hidden`. */
export function placeOf(layout: PageLayout, field: string): string {
	if (layout.hidden?.includes(field)) return 'hidden'
	return (layout.groups ?? []).find((g) => g.fields.includes(field))?.id ?? 'list'
}

/** Without the properties that are gone (deleted since), from its groups and hidden properties: a module left empty goes. */
export function withoutMissing(layout: PageLayout, fields: Field[]): PageLayout {
	const ids = new Set(fields.map((f) => f.id))
	let out = withGroups(layout, (layout.groups ?? []).flatMap((g) => {
		const fs = g.fields.filter((f) => ids.has(f))
		return g.kind === 'module' && !fs.length ? [] : [fs.length === g.fields.length ? g : { ...g, fields: fs }]
	}))
	if (layout.hidden?.some((f) => !ids.has(f))) out = withHidden(out, layout.hidden.filter((f) => ids.has(f)))
	return out
}

/** Whether a layout is the original one (nothing to keep: a database without a layout looks the same). */
export const isOriginal = (layout: PageLayout | null | undefined) =>
	!layout || (layout.tabs.length === 1 && layout.tabs[0].kind === 'content' && !layout.tabs[0].name && !layout.tabs[0].icon && propertiesAt(layout) === 'page' && !layout.groups?.length && !layout.hidden?.length)

/** The layout as it's kept: the original one as null. */
export const keptLayout = (layout: PageLayout): PageLayout | null => (isOriginal(layout) ? null : layout)
