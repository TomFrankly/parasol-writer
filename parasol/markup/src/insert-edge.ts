/**
 * Where the Text tool's insert line goes: the top or bottom edge of a block of text (a paragraph,
 * a heading, a list item, a card's text) the pointer is near. Clicking its + adds an empty copy of
 * that block there. Only blocks whose words the Text tool can type over, stacked top to bottom in
 * their parent (not side by side in a row), and never Markup's own parts.
 */
import { INSERT_HIT_PX } from '@parasolui/ui/drag';
import { isCopyText, isOwnUi } from './fields';

export type InsertEdge = {
	/** The block the new one copies. */
	el: Element;
	/** The new block goes above it (its top edge) rather than below. */
	before: boolean;
	/** The edge, and the block's span across, in window coordinates. */
	y: number;
	x: number;
	width: number;
};

const isInline = (el: Element) => getComputedStyle(el).display === 'inline';

/** Whether `el` holds words as running text: its own, or in the inline parts inside it (a link, a bold word). */
function ownsText(el: Element, depth = 0): boolean {
	for (const child of el.childNodes) {
		if (isCopyText(child)) return true;
		if (child instanceof Element && depth < 4 && isInline(child) && ownsText(child, depth + 1)) return true;
	}
	return false;
}

/** Whether `el`'s parent lays its children out top to bottom, so a new one goes above or below it. */
function stacks(el: Element): boolean {
	const parent = el.parentElement;
	if (!parent) return false;
	const cs = getComputedStyle(parent);
	if (cs.display.includes('flex')) return cs.flexDirection.startsWith('column');
	if (cs.display.includes('grid')) return cs.gridTemplateColumns.trim().split(/\s+/).length <= 1;
	return true;
}

/** A block of text a new block can go above or below. */
export function isTextBlock(el: Element): boolean {
	if (el === document.body || el === document.documentElement || isOwnUi(el)) return false;
	const display = getComputedStyle(el).display;
	if (display.startsWith('inline') || display.startsWith('table') || display === 'contents' || display === 'none') return false;
	return stacks(el) && ownsText(el);
}

/** The block of text `el` is in: itself, or the block its inline parent parts sit in. */
export function textBlockOf(el: Element | null): Element | null {
	for (let i = 0; el && i < 6; i++, el = el.parentElement) {
		if (isTextBlock(el)) return el;
		if (!isInline(el)) return null;
	}
	return null;
}

/**
 * The edge the pointer at (`x`, `y`) is near, or null. Above or below a block, an edge shows within
 * `hit` px; inside it, within a quarter of its height at most, so the middle of a line is still for
 * clicking its words. `at` finds the element at a point (`document.elementFromPoint`).
 */
export function edgeAt(x: number, y: number, at: (x: number, y: number) => Element | null = (px, py) => document.elementFromPoint(px, py), hit = INSERT_HIT_PX): InsertEdge | null {
	const blocks = new Set<Element>();
	for (const dy of [0, -hit, hit]) {
		const block = textBlockOf(at(x, y + dy));
		if (block) blocks.add(block);
	}
	let best: InsertEdge | null = null;
	let dist = Infinity;
	for (const el of blocks) {
		const r = el.getBoundingClientRect();
		if (x < r.left || x > r.right || !r.height) continue;
		const inside = Math.min(hit, r.height / 4);
		for (const before of [true, false]) {
			const edge = before ? r.top : r.bottom;
			const d = Math.abs(y - edge);
			const within = (before ? y < edge : y > edge) ? hit : inside;
			if (d >= within || d >= dist) continue;
			dist = d;
			best = { el, before, y: edge, x: r.left, width: r.width };
		}
	}
	return best;
}
