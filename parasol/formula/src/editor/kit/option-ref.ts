/** Chips that stand for one of the choices a formula fills (see FormulaChoices), not a field. */
import type { FormulaChoices } from '../types'
import type { FormulaRef } from '../../types'
export const OPTION_REF_PLUGIN = 'propertyOption'

export function isOptionRef(ref: FormulaRef | null | undefined): boolean {
	return ref?.plugin === OPTION_REF_PLUGIN
}
