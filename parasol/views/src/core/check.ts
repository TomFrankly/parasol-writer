/**
 * A property drawn as a checkbox at a list row's start (ListRows.check), as Things and Todoist draw
 * a task's: a checkbox property as itself, or a choice property whose groups say what they count as
 * (ChoiceGroup.counts), as Notion's Status is To-do, In progress and Complete. Plain functions, so a
 * store or a test can tell a row's state and what a click sets without the views.
 */
import type { CheckState, ChoiceGroup, Field, Value } from './model'

/** A choice field's groups that count as unchecked and as checked, or null while it lacks either (so it can't be a checkbox yet). */
export function checkGroups(f: Field): { unchecked: ChoiceGroup; checked: ChoiceGroup } | null {
	if (f.type !== 'choice') return null
	const groups = f.optionGroups ?? []
	const unchecked = groups.find((g) => g.counts === 'unchecked')
	const checked = groups.find((g) => g.counts === 'checked')
	return unchecked && checked ? { unchecked, checked } : null
}

/** Whether a list can draw the field as its rows' checkbox: a checkbox property, or a choice property with an unchecked and a checked group. */
export const canCheck = (f: Field): boolean => f.type === 'checkbox' || !!checkGroups(f)

/** What a row's value shows as: a checkbox's own, or the state of the group its option is in (none, or a group that counts as nothing: unchecked). */
export function checkStateOf(f: Field, v: Value | undefined): CheckState {
	if (f.type === 'checkbox') return v === true ? 'checked' : 'unchecked'
	if (typeof v !== 'string') return 'unchecked'
	const group = f.options?.find((o) => o.id === v)?.group
	return (group && f.optionGroups?.find((g) => g.id === group)?.counts) || 'unchecked'
}

/**
 * The value a click on the checkbox sets. A checkbox flips. A choice: unchecked or in between goes
 * to the checked group's first option; checked goes back to the field's default option when it is
 * in the unchecked group, else to that group's first option (Notion's Status, ticked in a list).
 * Undefined when there's no option to go to.
 */
export function toggledCheck(f: Field, v: Value | undefined): Value | undefined {
	if (f.type === 'checkbox') return v !== true
	const g = checkGroups(f)
	if (!g) return undefined
	const first = (group: string) => f.options?.find((o) => o.group === group)?.id
	if (checkStateOf(f, v) !== 'checked') return first(g.checked.id)
	const def = f.defaultOption && f.options?.find((o) => o.id === f.defaultOption && o.group === g.unchecked.id)
	return def ? def.id : first(g.unchecked.id)
}
