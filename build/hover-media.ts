/**
 * Hover styles only where there is a pointer that hovers. A touch screen keeps `:hover` on
 * whatever was last touched, so a row stays lit after a tap or a drag across a list. This PostCSS
 * plugin moves every `:hover` selector, the app's and the kit's, inside `@media (hover: hover)`.
 * A selector that only says what isn't hovered (`:not(:hover)`) stays where it is.
 */
import type { AtRule, Container, Plugin, Rule } from 'postcss'

const HOVER = /:hover\b/
const hovers = (selector: string) => HOVER.test(selector.replace(/:not\([^()]*:hover[^()]*\)/g, ''))

function inHoverMedia(rule: Rule): boolean {
	for (let up: Container | undefined = rule.parent as Container | undefined; up; up = up.parent as Container | undefined) {
		if (up.type === 'atrule' && (up as AtRule).name === 'media' && /hover\s*:/.test((up as AtRule).params)) return true
	}
	return false
}

export function hoverMedia(): Plugin {
	return {
		postcssPlugin: 'hover-media',
		Once(root, { atRule }) {
			const rules: Rule[] = []
			root.walkRules((rule) => {
				if (HOVER.test(rule.selector) && !inHoverMedia(rule)) rules.push(rule)
			})
			for (const rule of rules) {
				const hover = rule.selectors.filter(hovers)
				if (!hover.length) continue
				const rest = rule.selectors.filter((s) => !hovers(s))
				const media = atRule({ name: 'media', params: '(hover: hover)' })
				const moved = rule.clone({ selectors: hover })
				media.append(moved)
				rule.after(media)
				if (rest.length) rule.selectors = rest
				else rule.remove()
			}
		},
	}
}
