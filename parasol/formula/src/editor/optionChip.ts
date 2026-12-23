/**
 * How a chip for a select option or related page looks: the option's color,
 * or the page's icon before its title, as the property pickers show them.
 */

/** True when `icon` is an image address rather than an emoji. */
export function isIconImage(icon: string): boolean {
	return /^(https?:|data:|blob:|file:)/.test(icon)
}

/** CSS background for an option color. Empty for none. */
export function optionChipBackground(color: string): string {
	// The color names a CSS variable: anything else (a `;`, a `)`) would write CSS of its own.
	if (!/^[\w-]+$/.test(color) || color === 'default') return ''
	return `var(--color-option-${color}-bg)`
}

/**
 * The site a data chip's value comes from, when that isn't the page itself: "Tweet", "YouTube",
 * "Reddit", "LinkedIn", "Gmail". A Tweet's "Author" and the page's "Author" are different values,
 * and the chip alone didn't say which it was (App audit, Batch K, formula-token-ambiguous-source).
 * Page data (basicData, and siteData's Page Title / Page URL / Page Thumbnail / OpenGraph Title)
 * and option chips have none.
 */
export function refSourceLabel(ref: {
	plugin?: unknown
	source?: unknown
	name?: unknown
}): string {
	if (ref.plugin !== 'siteData') return ''
	const source = String(ref.source ?? '')
		.replace(/\s*\(.*\)\s*$/, '')
		.trim()
	if (!source || /^(page|opengraph)\b/i.test(source)) return ''
	// "Tweet Text" already says it.
	const name = String(ref.name ?? '').trim().toLowerCase()
	if (name.startsWith(source.toLowerCase())) return ''
	return source
}

/** Fills `el` with the chip's icon, source ("Tweet ·") and name, and colors it. */
export function paintOptionChip(
	el: HTMLElement,
	chip: { name: string; color: string; icon: string; source?: string },
): void {
	el.replaceChildren()
	el.style.background = optionChipBackground(chip.color)
	if (chip.icon) {
		const icon = document.createElement(isIconImage(chip.icon) ? 'img' : 'span')
		icon.className = 'option-chip-icon'
		if (icon instanceof HTMLImageElement) {
			icon.src = chip.icon
			icon.alt = ''
		} else {
			icon.textContent = chip.icon
		}
		el.append(icon)
	}
	if (chip.source) {
		const source = document.createElement('span')
		source.className = 'option-chip-source'
		source.textContent = `${chip.source} · `
		el.append(source)
	}
	el.append(chip.name)
}
