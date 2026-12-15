/**
 * The words a part of the page carries, each one a field that markup mode can read and change:
 * its text, its tooltip (a `shellTooltip` tip, a `data-tip`, a `title`, or a Bits UI tooltip while
 * it's open), its label for screen readers, its placeholder and its alt text.
 */
import { overrideShellTip, shellTipOf } from '@parasolui/ui/desktop';
import { describe, sourceOf, type Source } from './source';

export type Kind = 'text' | 'tooltip' | 'label' | 'placeholder' | 'alt';

export type Field = {
	kind: Kind;
	node: Text | Element;
	/** The attribute it lives in; none for text. */
	attr?: string;
	value: string;
	source: Source | null;
	element: string;
};

export const KIND_LABEL: Record<Kind, string> = {
	text: 'Text',
	tooltip: 'Tooltip',
	label: 'Screen-reader label',
	placeholder: 'Placeholder',
	alt: 'Alt text'
};

/** Markup mode's own parts never count as the app (nor anything an app marks `data-markup-ui`). */
export const OWN_UI = '[data-markup-ui], [data-markup-popover]';

/**
 * The "attribute" a `shellTooltip` tip lives in. It isn't one: the tip is held by the attachment,
 * so it's read with `shellTipOf` and changed in place with `overrideShellTip`.
 */
export const SHELL_TIP = 'shellTooltip';

/** An attribute's value, a shellTooltip tip's text included. */
export function getAttr(el: Element, attr: string): string | null {
	if (attr === SHELL_TIP) return shellTipOf(el)?.text ?? null;
	return el.getAttribute(attr);
}

/** Sets an attribute, or a shellTooltip tip's text; null takes it away. */
export function setAttr(el: Element, attr: string, value: string | null) {
	if (attr === SHELL_TIP) {
		if (el instanceof HTMLElement) overrideShellTip(el, value);
	} else if (value == null) el.removeAttribute(attr);
	else el.setAttribute(attr, value);
}

const ATTRS: { attr: string; kind: Kind }[] = [
	{ attr: SHELL_TIP, kind: 'tooltip' },
	{ attr: 'data-tip', kind: 'tooltip' },
	{ attr: 'title', kind: 'tooltip' },
	{ attr: 'aria-label', kind: 'label' },
	{ attr: 'placeholder', kind: 'placeholder' },
	{ attr: 'alt', kind: 'alt' }
];

const MAX_FIELDS = 40;

export function isOwnUi(node: Node | null): boolean {
	const el = node instanceof Element ? node : (node?.parentElement ?? null);
	return !!el?.closest(OWN_UI);
}

/** Text worth editing: not blank, not inside a style or script, not the app's own canvases. */
export function isCopyText(node: Node | null): node is Text {
	if (!(node instanceof Text) || !node.data.trim()) return false;
	const parent = node.parentElement;
	return !!parent && !parent.closest('script, style, noscript, template') && !isOwnUi(parent);
}

export function textField(node: Text): Field {
	const el = node.parentElement!;
	return { kind: 'text', node, value: node.data.trim(), source: sourceOf(node), element: describe(el) };
}

function attrFields(el: Element): Field[] {
	const out: Field[] = [];
	for (const { attr, kind } of ATTRS) {
		const value = getAttr(el, attr);
		if (!value?.trim()) continue;
		// An app's tooltip can move `title` to `data-tip`; only one of them is the tooltip.
		if (attr === 'title' && (el.hasAttribute('data-tip') || shellTipOf(el))) continue;
		out.push({ kind, node: el, attr, value, source: sourceOf(el), element: describe(el) });
	}
	return out;
}

/** A Bits UI tooltip only exists while it shows; this finds the one for `el`, if it's open. */
export function openTooltipFor(el: Element): Element | null {
	const trigger = el.closest('[data-slot="tooltip-trigger"]');
	if (!trigger) return null;
	const open = [...document.querySelectorAll('[data-slot="tooltip-content"]')];
	const id = trigger.getAttribute('aria-describedby');
	return open.find((c) => id && c.id === id) ?? (open.length === 1 ? open[0] : null);
}

/** Every field in `el` and below it, plus its tooltip when that's showing. */
export function fieldsOf(el: Element): Field[] {
	const out: Field[] = [];
	const walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
	for (let node: Node | null = el; node && out.length < MAX_FIELDS; node = walker.nextNode()) {
		if (node instanceof Text) {
			if (isCopyText(node)) out.push(textField(node));
		} else if (node instanceof Element && !isOwnUi(node)) {
			out.push(...attrFields(node));
		}
	}
	const tip = openTooltipFor(el);
	if (tip) {
		const tw = document.createTreeWalker(tip, NodeFilter.SHOW_TEXT);
		for (let t = tw.nextNode(); t; t = tw.nextNode()) {
			if (isCopyText(t)) out.push({ ...textField(t), kind: 'tooltip' });
		}
	}
	return out;
}

/** Whether a part has any words of its own, so hovering stops there. */
export function hasCopy(el: Element): boolean {
	if (ATTRS.some(({ attr }) => getAttr(el, attr)?.trim())) return true;
	if (el.matches('[data-slot="tooltip-trigger"]')) return true;
	for (const child of el.childNodes) if (isCopyText(child)) return true;
	return false;
}

export function readField(f: Pick<Field, 'node' | 'attr'>): string {
	return f.attr ? (getAttr(f.node as Element, f.attr) ?? '') : (f.node as Text).data.trim();
}

/** Writes a value back, keeping the spaces around text so it still sits right in its sentence. */
export function writeField(f: Pick<Field, 'node' | 'attr'>, value: string) {
	if (f.attr) {
		setAttr(f.node as Element, f.attr, value);
		return;
	}
	const text = f.node as Text;
	const [, lead, , trail] = text.data.match(/^(\s*)([\s\S]*?)(\s*)$/) ?? ['', '', '', ''];
	const next = lead + value + trail;
	if (text.data !== next) text.data = next;
}

/**
 * The tip the app shows for `el`: its `shellTooltip` tip, a `data-tip`, a `title`, or an icon-only
 * control's `aria-label`. Null when it has none, or an empty `data-tip` turns it off.
 */
export function tipOf(el: Element): { attr: string; text: string } | null {
	if (el.getAttribute('data-tip')?.trim() === '') return null;
	for (const attr of [SHELL_TIP, 'data-tip', 'title']) {
		const text = getAttr(el, attr);
		if (text?.trim()) return { attr, text };
	}
	if (el.matches('button, [role="button"], a') && !el.textContent?.trim()) {
		const text = el.getAttribute('aria-label');
		if (text?.trim()) return { attr: 'aria-label', text };
	}
	return null;
}

/** A little of what a part says, to find it again after a reload. */
export function quoteOf(el: Element): string {
	return (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
}
