/**
 * What a part really looks like, for the Style tool: the family the browser draws it in (not just
 * the first name in its stack), its colour as hex, and whether it has any text at all.
 */

const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'math', 'emoji', 'fangsong']);

/** The families in a CSS font-family list, unquoted. */
export const familiesOf = (stack: string) =>
	stack
		.split(',')
		.map((f) => f.trim().replace(/^['"]|['"]$/g, ''))
		.filter(Boolean);

let ctx: CanvasRenderingContext2D | null | undefined;
/** Whether the browser has `family`: text set in it measures unlike both fallbacks. */
function available(family: string) {
	if (typeof document === 'undefined') return false;
	// A face the app registers counts, loaded or not: the part is meant to be drawn in it.
	for (const face of document.fonts ?? []) if (face.family.replace(/^['"]|['"]$/g, '') === family && face.status !== 'error') return true;
	ctx ??= document.createElement('canvas').getContext('2d');
	if (!ctx) return false;
	const sample = 'mmmmmmmmmmlliWW@#0';
	const width = (font: string) => ((ctx!.font = font), ctx!.measureText(sample).width);
	return ['monospace', 'serif'].some((fb) => width(`72px "${family}", ${fb}`) !== width(`72px ${fb}`));
}

/** The first family in `stack` the browser can draw, else its generic fallback. */
export function renderedFamily(stack: string) {
	const list = familiesOf(stack);
	for (const f of list) if (GENERIC.has(f) || f.startsWith('ui-') || f.startsWith('-apple-') || available(f)) return f;
	return list[0] ?? '';
}

/** `rgb(…)` / `rgba(…)` as #rrggbb; anything else as it is. */
export function rgbToHex(color: string) {
	const m = color.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
	if (!m) return color;
	return '#' + m.slice(1, 4).map((n) => Math.round(Number(n)).toString(16).padStart(2, '0')).join('');
}

/** Whether `el` has words of its own to style (an SVG logo or an icon has none). */
export function hasText(el: Element) {
	const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
	for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.textContent?.trim() && !n.parentElement?.closest('svg')) return true;
	return false;
}

/** A computed length as a number of px; `normal` line height and letter spacing as what they draw. */
export function pxOf(prop: string, value: string, fontSize: number) {
	if (value === 'normal') return prop === 'line-height' ? Math.round(fontSize * 1.2) : 0;
	const n = Number.parseFloat(value);
	return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

/** A rule every element gets (a reset such as `*, ::before, ::after`), not one about this part. */
const universal = (selector: string) => selector.split(',').every((s) => /^\s*(\*|html|:root|:host)?(::?[\w-]+(\([^)]*\))?)*\s*$/.test(s));

/** The property names a declaration block sets, as they're written (shorthands stay shorthands). */
export function namesIn(cssText: string): string[] {
	return cssText
		.split(/;(?![^(]*\))/)
		.map((d) => d.slice(0, d.indexOf(':')).trim().toLowerCase())
		.filter((p) => p && !p.startsWith('-'));
}

/**
 * Every property the page's styles set on `el` (its matching rules and its own style), in the order
 * they're written, as a browser's inspector lists them. Resets every element gets, custom properties
 * and vendor prefixes are left out; a rule the browser can't match (a selector it doesn't know) is skipped.
 */
export function declaredProps(el: Element): string[] {
	const props = new Set<string>();
	const take = (style: CSSStyleDeclaration) => {
		for (const p of namesIn(style.cssText)) props.add(p);
	};
	const visit = (rules: CSSRuleList) => {
		for (const r of rules) {
			if (r instanceof CSSStyleRule) {
				let hit = false;
				try {
					hit = !universal(r.selectorText) && el.matches(r.selectorText);
				} catch {
					hit = false;
				}
				if (hit) take(r.style);
			} else if (r instanceof CSSMediaRule) {
				if (matchMedia(r.conditionText).matches) visit(r.cssRules);
			} else if (r instanceof CSSSupportsRule) {
				if (CSS.supports(r.conditionText)) visit(r.cssRules);
			} else if ('cssRules' in r && r.cssRules instanceof CSSRuleList) visit(r.cssRules);
		}
	};
	for (const sheet of document.styleSheets) {
		try {
			visit(sheet.cssRules);
		} catch {
			// Another origin's sheet: its rules can't be read.
		}
	}
	if (el instanceof HTMLElement || el instanceof SVGElement) take(el.style);
	return [...props];
}

/** `value` with its first number stepped by `by` (as arrow keys do in an inspector); null when it has none. */
export function stepNumber(value: string, by: number): string | null {
	const m = value.match(/-?\d*\.?\d+/);
	if (!m || m.index == null) return null;
	const n = Math.round((Number.parseFloat(m[0]) + by) * 100) / 100;
	return value.slice(0, m.index) + n + value.slice(m.index + m[0].length);
}

/**
 * Whether a margin side is `auto`. The browser gives an auto margin as the room it takes (788px),
 * so it's tried as `auto` for a moment: the same length back means it was auto.
 */
export function autoMargin(el: Element, prop: string): boolean {
	if (!(el instanceof HTMLElement) || !/^margin-(top|right|bottom|left)$/.test(prop)) return false;
	const now = getComputedStyle(el).getPropertyValue(prop);
	if (now === 'auto') return true;
	if (!now || now === '0px') return false;
	const value = el.style.getPropertyValue(prop);
	const priority = el.style.getPropertyPriority(prop);
	el.style.setProperty(prop, 'auto', 'important');
	const asAuto = getComputedStyle(el).getPropertyValue(prop);
	if (value) el.style.setProperty(prop, value, priority);
	else el.style.removeProperty(prop);
	return asAuto === now;
}
