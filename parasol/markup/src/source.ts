/**
 * Where a part of the page comes from in the source. Svelte's dev build tags each element it
 * makes with `__svelte_meta`: the file, line and column of its tag, and a stack of the blocks and
 * components that rendered it. Production builds carry none of this, so markup mode is dev-only.
 */
import { markupConfig } from './state.svelte';

type DevStack = { type: string; file?: string; line: number; column: number; parent: DevStack | null };
type Meta = { loc: { file: string; line: number; column: number }; parent: DevStack | null };

export type Source = {
	/** The element's tag in its template, `apps/web/src/…svelte:line:column`. */
	at: string;
	/** Where the components above it were used, nearest first: text passed in as a prop lives here. */
	usedFrom: string[];
};

/** `a/b/../c` → `a/c`; leading `..` that climb past the start are dropped. */
function tidy(path: string): string {
	const out: string[] = [];
	for (const part of path.split('/')) {
		if (!part || part === '.') continue;
		if (part === '..') out.pop();
		else out.push(part);
	}
	return out.join('/');
}

/**
 * A file as the repo names it. Svelte names a file from the folder the dev server runs in
 * (`src/App.svelte`, `../../packages/ui/src/…`), so `base` (that folder, from the repo's root) goes
 * in front. An absolute path, or one with no base to go on, starts at its package's `src/` (or the
 * package name for a dependency); one inside `repo` (the repo's folder on this machine) is named
 * from the repo's root.
 */
export function shortPath(file: string, base = markupConfig.base, repo = markupConfig.repo): string {
	const nm = file.search(/(^|\/)node_modules\//);
	if (nm >= 0) return file.slice(nm).replace(/^\//, '');
	if (repo && file.startsWith(`${repo.replace(/\/+$/, '')}/`)) return tidy(file.slice(repo.replace(/\/+$/, '').length + 1));
	if (!file.startsWith('/') && base) return tidy(`${base}/${file}`);
	if (!file.startsWith('/')) return tidy(file);
	const src = file.lastIndexOf('/src/');
	return src >= 0 ? file.slice(src + 1) : file.replace(/^\/+/, '');
}

const inLib = (file: string) => markupConfig.library(file);

function metaOf(node: Node | null): Meta | null {
	for (let el = node instanceof Element ? node : (node?.parentElement ?? null); el; el = el.parentElement) {
		const meta = (el as Element & { __svelte_meta?: Meta }).__svelte_meta;
		if (meta?.loc) return meta;
	}
	return null;
}

export function sourceOf(node: Node | null): Source | null {
	const meta = metaOf(node);
	if (!meta) return null;
	let { file, line, column } = meta.loc;
	let stack = meta.parent;
	// A library's element (bits-ui's, a kit part's): point at where the app's code uses it instead.
	while (inLib(shortPath(file)) && stack) {
		if (stack.type === 'component' && stack.file && !inLib(shortPath(stack.file))) ({ file, line, column } = stack as Required<DevStack>);
		stack = stack.parent;
	}
	const at = `${shortPath(file)}:${line}:${column + 1}`;
	// The nearest call site in each file: a prop's words live in the first file outside this one.
	const usedFrom: string[] = [];
	const seen = new Set([shortPath(file)]);
	for (let s = stack; s && usedFrom.length < 5; s = s.parent) {
		if (s.type !== 'component' || !s.file) continue;
		const path = shortPath(s.file);
		if (inLib(path) || seen.has(path)) continue;
		seen.add(path);
		usedFrom.push(`${path}:${s.line}`);
	}
	return { at, usedFrom };
}

/** A short name for an element a person would recognise: its tag and what it says. */
export function describe(el: Element): string {
	const tag = el.tagName.toLowerCase();
	const role = el.getAttribute('role');
	const label =
		el.getAttribute('aria-label') ||
		el.getAttribute('data-tip') ||
		el.getAttribute('title') ||
		el.getAttribute('placeholder') ||
		(el.textContent ?? '').replace(/\s+/g, ' ').trim();
	const name = label.length > 48 ? label.slice(0, 47) + '…' : label;
	const testid = el.getAttribute('data-testid');
	return [role && role !== tag ? `${tag}[role=${role}]` : tag, name && `“${name}”`, testid && `#${testid}`]
		.filter(Boolean)
		.join(' ');
}
