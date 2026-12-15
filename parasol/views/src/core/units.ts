/**
 * A number field's unit (Field.unit, Field.unitAt): the presets the field's menu offers, grouped,
 * and where a unit sits. Currency goes before the number ($12), everything else after (12 h);
 * `unitAt` overrides that for a custom unit.
 */
import type { Field } from './model'

export type UnitGroup = { label: string; units: readonly string[] }

/** The presets, in the menu's order. Currency is written before the number. */
export const UNIT_GROUPS: readonly UnitGroup[] = [
	{ label: 'Currency', units: ['$', '€', '£', '¥'] },
	{ label: 'Time', units: ['ms', 's', 'min', 'h', 'd'] },
	{ label: 'Percent', units: ['%'] },
	{ label: 'Size', units: ['px', 'KB', 'MB', 'GB'] },
]

const CURRENCY = new Set(UNIT_GROUPS[0].units)

/** Whether `unit` is one of the presets (anything else is a custom unit). */
export const isPresetUnit = (unit: string) => UNIT_GROUPS.some((g) => g.units.includes(unit))

/** Where a field's unit sits: its own `unitAt`, else before for a currency, after for anything else. */
export const unitAt = (f: Pick<Field, 'unit' | 'unitAt'>): 'before' | 'after' => f.unitAt ?? (f.unit && CURRENCY.has(f.unit) ? 'before' : 'after')

/** The field patch that sets a unit ('' or undefined takes it away). It sits where `unitAt` puts it. */
export const unitPatch = (unit: string | undefined): Pick<Field, 'unit' | 'unitAt'> => ({ unit: unit?.trim() || undefined, unitAt: undefined })

/** Whether a space goes between a number and its unit: yes for a word (`12 h`), no for a symbol (`$12`, `50%`). */
export const unitSpaced = (f: Pick<Field, 'unit'>) => !!f.unit && /^\p{L}/u.test(f.unit)
