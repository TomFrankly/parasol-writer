/**
 * A shellTooltip that is set up when the pointer first comes over the element: one listener until
 * then, where shellTooltip adds eight and registers the element. For the many small things a view
 * draws per row that never take focus (a list row's values, each named in its tooltip): a list
 * redraws hundreds of them as it scrolls, and nearly none is ever hovered.
 *
 *   <span {@attach hoverTip(f.name)}>…</span>
 *
 * Shown the same way and at the same time as shellTooltip's: the pointer's first move over the
 * element, which comes after the `pointerover` that sets it up, starts the tooltip's delay. Only
 * for an element that is never focused: a keyboard focus before any hover would show no tooltip.
 * Until it is first hovered, a dev tool that lists the page's tips (markup mode) doesn't list it.
 */
import type { Attachment } from 'svelte/attachments'
import { shellTooltip } from '@parasolui/ui/desktop'

type ShellTipInput = Parameters<typeof shellTooltip>[0]

export function hoverTip(input: ShellTipInput): Attachment | undefined {
	if (!input) return undefined
	return (element) => {
		let off: void | (() => void)
		const arm = () => {
			element.removeEventListener('pointerover', arm)
			off = shellTooltip(input)(element)
		}
		element.addEventListener('pointerover', arm)
		return () => {
			element.removeEventListener('pointerover', arm)
			if (typeof off === 'function') off()
		}
	}
}
