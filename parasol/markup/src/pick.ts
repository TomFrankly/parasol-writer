/**
 * The element picker's facts about a part of the page: where its source is (`file:line`), the
 * components it sits in, a CSS selector that finds it again, and its box in the window. A note made
 * by picking a part carries them, so whoever reads the note can find the part in the code and on
 * the page.
 *
 * Its source comes from the dev server's `data-parasol-src` tags (markup()'s source tags: a kit part
 * names the line that used it), else from Svelte's own dev tags (`sourceOf`).
 */
import { shortPath, sourceOf } from './source';
import { markupConfig } from './state.svelte';

/** The source tags' attribute. Only the dev server writes them, so a build (`import.meta.env.DEV` false) reads none. */
export const SRC_ATTR: string | null = import.meta.env.DEV ? 'data-parasol-src' : null;

export type Box = { x: number; y: number; width: number; height: number };
export type Pick = {
	/** The file and line that drew it (a kit part: the line that used it), or null without tags. */
	source: string | null;
	/** The components it sits in, outermost first, each `file:line` where it was used. */
	chain: string[];
	/** A CSS selector that finds it (unique on the page when it was picked). */
	selector: string;
	/** Its box in the window, in CSS pixels, when it was picked. */
	box: Box;
	viewport: { width: number; height: number; dpr: number };
};

/** The nearest tagged element at or above `el`. */
export const taggedOf = (el: Element | null): Element | null => (SRC_ATTR && el?.closest(`[${SRC_ATTR}]`)) || null;

/** `el`'s source tag, `file:line`, or null. */
export const srcOf = (el: Element | null): string | null => taggedOf(el)?.getAttribute(SRC_ATTR!) ?? null;

/** A component's name from its file: `apps/web/src/Thing.svelte:12` → `Thing`. */
export const componentName = (src: string) => (src.replace(/:\d+(:\d+)?$/, '').split('/').pop() ?? src).replace(/\.svelte$/, '');

type DevStack = { type: string; file?: string; line: number; parent: DevStack | null };
type Meta = { loc: { file: string; line: number }; parent: DevStack | null };

/**
 * The components `el` sits in, outermost first, as `file:line` of the tag that used each one.
 * From Svelte's dev tags (each component's call site); without them, from the source tags of the
 * elements above it (each file once).
 */
export function chainOf(el: Element): string[] {
	for (let at: Element | null = el; at; at = at.parentElement) {
		const meta = (at as Element & { __svelte_meta?: Meta }).__svelte_meta;
		if (!meta?.loc) continue;
		const out: string[] = [];
		for (let s = meta.parent; s; s = s.parent) if (s.type === 'component' && s.file) out.push(`${shortPath(s.file)}:${s.line}`);
		out.reverse();
		// The innermost: the file whose template drew the element.
		out.push(`${shortPath(meta.loc.file)}:${meta.loc.line}`);
		return dedupeFiles(out);
	}
	const out: string[] = [];
	for (let at = taggedOf(el); at; at = taggedOf(at.parentElement)) out.push(at.getAttribute(SRC_ATTR!)!);
	return dedupeFiles(out.reverse());
}

/** One entry per run of the same file, its innermost line (a component's elements nest in its own file). */
function dedupeFiles(list: string[]): string[] {
	const out: string[] = [];
	for (const s of list) {
		const file = s.replace(/:\d+$/, '');
		if (out.length && out.at(-1)!.replace(/:\d+$/, '') === file) out[out.length - 1] = s;
		else out.push(s);
	}
	return out;
}

const cssEscape = (s: string) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : s.replace(/[^\w-]/g, (c) => `\\${c}`));

/** One step of a selector for `el` among its siblings. */
function stepOf(el: Element): string {
	const testid = el.getAttribute('data-testid');
	if (testid) return `[data-testid="${testid.replace(/"/g, '\\"')}"]`;
	const tag = el.tagName.toLowerCase();
	const parent = el.parentElement;
	if (!parent) return tag;
	const same = [...parent.children].filter((c) => c.tagName === el.tagName);
	return same.length === 1 ? tag : `${tag}:nth-of-type(${same.indexOf(el) + 1})`;
}

/**
 * A CSS selector for `el`: its id when that's unique, else steps up from it (`[data-testid]`,
 * else the tag and its place among its siblings) until the selector finds only it.
 */
export function selectorOf(el: Element, root: ParentNode = el.ownerDocument): string {
	const unique = (sel: string) => {
		try {
			const hits = root.querySelectorAll(sel);
			return hits.length === 1 && hits[0] === el;
		} catch {
			return false;
		}
	};
	if (el.id && /^[A-Za-z][\w-]*$/.test(el.id) && unique(`#${cssEscape(el.id)}`)) return `#${cssEscape(el.id)}`;
	const steps: string[] = [];
	for (let at: Element | null = el; at && at.tagName !== 'HTML'; at = at.parentElement) {
		if (at !== el && at.id && /^[A-Za-z][\w-]*$/.test(at.id)) {
			steps.unshift(`#${cssEscape(at.id)}`);
			if (unique(steps.join(' > '))) return steps.join(' > ');
			steps.shift();
		}
		steps.unshift(stepOf(at));
		if (unique(steps.join(' > '))) return steps.join(' > ');
	}
	return steps.join(' > ');
}

const round = (n: number) => Math.round(n * 10) / 10;

/** Everything a pick records about `el`. */
export function pickOf(el: Element): Pick {
	const r = el.getBoundingClientRect();
	const view = el.ownerDocument.defaultView;
	return {
		source: srcOf(el) ?? sourceOf(el)?.at.replace(/:\d+$/, '') ?? null,
		chain: chainOf(el),
		selector: selectorOf(el),
		box: { x: round(r.left), y: round(r.top), width: round(r.width), height: round(r.height) },
		viewport: { width: view?.innerWidth ?? 0, height: view?.innerHeight ?? 0, dpr: view?.devicePixelRatio ?? 1 }
	};
}

/**
 * The chain as a person reads it: `Workspace › DbView › Table`. Shared building blocks (the kit, a
 * dependency) are left out but for the innermost, and each name shows once in a row.
 */
export function chainLabel(chain: string[], last = 4, library = markupConfig.library): string {
	const names = chain.filter((c, i) => i === chain.length - 1 || !library(c)).map(componentName);
	return names
		.filter((n, i) => n !== names[i - 1])
		.slice(-last)
		.join(' › ');
}
