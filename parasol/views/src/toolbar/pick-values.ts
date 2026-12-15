/**
 * What a choice or ref rule's value picker lists, and how the picked rows become the rule's value.
 * A rule holds one option (or thing) as a string, as it always has, and several as a list.
 *
 * A choice field's picker lists its groups of options first (Field.optionGroups, picked as
 * `group:<id>`, core/types' GROUP_ARG), then its options. A ref field's lists every thing its
 * resolver offers as a group (RefResolver.groupList, else what its search lists with no query), by
 * name, after This Page where the view sits on a page.
 */
import type { TagOption } from '@parasolui/ui/tag-picker'
import type { Field, Value } from '../core/model'
import { GROUP_ARG, groupOptions } from '../core/types'
import { refInfo, refResolver } from '../core/refs'
import { THIS_PAGE, THIS_PAGE_LABEL } from '../core/view'

/** The ids a rule's value holds: none, one, or a list. */
export const pickedIds = (v: Value): string[] => (Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : [])

/** Picked ids as a rule's value: nothing as null, one as itself, several as a list. */
export const asRuleValue = (ids: string[]): Value => (ids.length === 0 ? null : ids.length === 1 ? ids[0] : ids)

/** A choice rule's rows: each group of options that holds any (noted "Group"), then the options. */
export function choiceRows(f: Field): TagOption[] {
	const groups = (f.optionGroups ?? []).filter((g) => groupOptions(f, g.id).length).map((g): TagOption => ({ id: GROUP_ARG + g.id, label: g.label, hue: g.hue, note: 'Group' }))
	return [...groups, ...(f.options ?? []).map((o): TagOption => ({ id: o.id, label: o.label, hue: o.hue }))]
}

/**
 * A ref rule's rows: the things the field can point at, or undefined when the resolver can't list
 * them (the rule then takes a typed name). On a view that sits on a page (`page`, ViewConfig.page),
 * This Page comes first (core/view THIS_PAGE, Notion's "This page"): the page the view is on,
 * whichever it is. Elsewhere it's listed only while the rule holds it, so it can be unpicked.
 */
export function refRows(f: Field, picked: string[] = [], page?: string): TagOption[] | undefined {
	const r = refResolver()
	const list = r?.groupList?.(f.refKinds) ?? r?.search?.('', f.refKinds).map((h) => h.id)
	if (!list?.length && !page && !picked.includes(THIS_PAGE)) return undefined
	const things = (list ?? []).filter((id) => id !== THIS_PAGE)
	// A thing picked before it left the list (deleted, renamed away) still shows, so it can be unpicked.
	const all = [...(page || picked.includes(THIS_PAGE) ? [THIS_PAGE] : []), ...things, ...picked.filter((id) => id !== THIS_PAGE && !things.includes(id))]
	return all.map((id) => (id === THIS_PAGE ? { id, label: THIS_PAGE_LABEL, ...(page ? {} : { note: 'No page here' }) } : { id, label: refInfo(id).name || id }))
}

/** The label a picked id reads as: a group's or an option's, or a thing's name (This Page by that name). */
export function pickedLabel(f: Field, id: string): string {
	if (id === THIS_PAGE) return THIS_PAGE_LABEL
	if (f.type === 'ref') return refInfo(id).name || id
	if (id.startsWith(GROUP_ARG)) return f.optionGroups?.find((g) => GROUP_ARG + g.id === id)?.label ?? ''
	return f.options?.find((o) => o.id === id)?.label ?? ''
}
