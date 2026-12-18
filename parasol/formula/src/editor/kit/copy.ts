/** Copying a value, and saying so on the button that did it. */
import type { FormulaValue } from '../../types'
import { announce } from '@parasolui/ui/a11y'
import { formatFormulaValue } from '../../values'
import { copiedState } from './copied.svelte'

/** Copies text; false when the clipboard refused. */
export async function copyText(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text)
		return true
	} catch {
		return false
	}
}

/** Copies a formula value as the text its preview shows. */
export function copyFormulaValue(value: FormulaValue): Promise<boolean> {
	return copyText(formatFormulaValue(value))
}

let timer: ReturnType<typeof setTimeout> | undefined

/** The button named `key` says "Copied" in its tooltip for a moment, and screen readers hear it. */
export function confirmCopied(key: string): void {
	copiedState.key = key
	announce('Copied')
	clearTimeout(timer)
	timer = setTimeout(() => (copiedState.key = null), 1200)
}

/** A copy button's tooltip: "Copied" just after it copied, else its own text. */
export const copyTip = (key: string, text: string): string => (copiedState.key === key ? 'Copied' : text)
