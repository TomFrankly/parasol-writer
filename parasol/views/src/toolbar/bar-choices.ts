/**
 * What the filter bar's "+ Filter" and the toolbar's Filter button list: the properties a simple
 * filter can test, then "Add advanced filter" while the view has none (Notion's one advanced
 * filter: a group of rules at the top level, FilterChips).
 */
import type { Field } from '../core/model'
import type { ViewModel } from '../view-model.svelte'

/** The list's last row: adds the advanced filter. */
export const ADVANCED = 'advanced' as const
export type FilterChoice = Field | typeof ADVANCED

export function filterChoices(vm: ViewModel, advanced: boolean): FilterChoice[] {
	const fields: FilterChoice[] = vm.source.fields.filter((f) => vm.canFilterBy(f))
	return advanced ? [...fields, ADVANCED] : fields
}
