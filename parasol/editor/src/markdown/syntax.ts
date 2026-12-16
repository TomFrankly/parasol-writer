/**
 * Markdown's small pieces of syntax, shared by the reader, the writer and the rules (through the
 * reader and writer they get): brackets, link destinations, code spans, emphasis closers and
 * escapes. Pure string functions; no schema, no DOM.
 */

/** The characters a backslash escapes. */
export const PUNCT = /[!-/:-@[-`{-~]/;
export const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);
export const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** Text with Markdown's backslash escapes taken out. */
export const unescape = (s: string) => s.replace(/\\([!-/:-@[-`{-~])/g, '$1');

/**
 * A link or picture address kept as written (`cells.md` stays relative), unless it's a script or
 * another scheme a page can't follow. The scheme is checked with spaces and control characters
 * taken out, as a browser reads it (`java\tscript:` is `javascript:`). The link mark shows and
 * reads its address with this too (extensions/link/href.ts).
 */
export function keptHref(raw: string | null | undefined): string | null {
	const href = (raw ?? '').trim();
	if (!href) return null;
	// eslint-disable-next-line no-control-regex
	const probe = href.replace(/[\u0000-\u0020\u007f]/g, '');
	if (/^(https?:|mailto:)/i.test(probe)) return href;
	// A host and port (`localhost:5173/x`) isn't a scheme.
	return /^[a-z][a-z0-9+.-]*:(?!\d+(?:[/?#]|$))/i.test(probe) ? null : href;
}

/** Where a code span that opens at `i` (a run of `n` backticks) closes, or -1. */
export function codeClose(s: string, i: number, n: number): number {
	for (let j = i + n; j < s.length; ) {
		if (s[j] !== '`') {
			j++;
			continue;
		}
		let run = 0;
		while (s[j + run] === '`') run++;
		if (run === n) return j;
		j += run;
	}
	return -1;
}

/** Skips a code span or an escape at `j`; returns where scanning goes on, or j when there's neither. */
function skip(s: string, j: number): number {
	if (s[j] === '\\' && j + 1 < s.length) return j + 2;
	if (s[j] === '`') {
		let n = 0;
		while (s[j + n] === '`') n++;
		const end = codeClose(s, j, n);
		return end < 0 ? j + n : end + n;
	}
	return j;
}

/** The `]` that closes the `[` at `i`, allowing nested brackets, or -1. */
export function bracketClose(s: string, i: number): number {
	let depth = 0;
	for (let j = i; j < s.length; ) {
		const k = skip(s, j);
		if (k !== j) {
			j = k;
			continue;
		}
		if (s[j] === '[') depth++;
		else if (s[j] === ']' && --depth === 0) return j;
		j++;
	}
	return -1;
}

/** A link or picture destination right after `](`: `(href)`, `(<href>)` or `(href "title")`. */
export function destination(s: string, open: number): { href: string; title?: string; end: number } | null {
	let j = open + 1;
	while (s[j] === ' ') j++;
	let href = '';
	if (s[j] === '<') {
		const close = s.indexOf('>', j);
		if (close < 0) return null;
		href = s.slice(j + 1, close);
		j = close + 1;
	} else {
		let depth = 0;
		const start = j;
		for (; j < s.length; j++) {
			const c = s[j];
			if (c === '\\' && j + 1 < s.length) {
				j++;
				continue;
			}
			if (/\s/.test(c)) break;
			if (c === '(') depth++;
			else if (c === ')') {
				if (depth === 0) break;
				depth--;
			}
		}
		href = unescape(s.slice(start, j));
	}
	const title = /^\s+("[^"]*"|'[^']*')/.exec(s.slice(j));
	if (title) j += title[0].length;
	while (s[j] === ' ') j++;
	if (s[j] !== ')') return null;
	return title ? { href, title: title[1].slice(1, -1), end: j + 1 } : { href, end: j + 1 };
}

/** A link title as Markdown writes it after the address: `"…"`, or `'…'` when it holds a `"`. */
export function linkTitle(title: string): string {
	if (!title.includes('"')) return `"${title}"`;
	return title.includes("'") ? `"${title.replace(/"/g, '\u201d')}"` : `'${title}'`;
}

/** `[label](destination)` with its `[` at `i`, or null. */
export function linkAt(s: string, i: number): { label: string; href: string; title?: string; end: number } | null {
	const close = bracketClose(s, i);
	const dest = close > i && s[close + 1] === '(' ? destination(s, close + 1) : null;
	return dest ? { label: s.slice(i + 1, close), ...dest } : null;
}

/** Where emphasis opened by `delim` at `i` closes: the next run of the same delimiter that can close, or -1. */
export function delimClose(s: string, i: number, delim: string): number {
	const c = delim[0];
	for (let j = i + delim.length; j < s.length; ) {
		const k = skip(s, j);
		if (k !== j) {
			j = k;
			continue;
		}
		if (s[j] !== c) {
			j++;
			continue;
		}
		let run = 0;
		while (s[j + run] === c) run++;
		// A single * or _ closes on a run of one, or the last of three (`*a **b***`); ** and ~~ on the
		// last two of a run (`**a *b***`).
		const fits = delim.length === 1 ? run === 1 || run === 3 : run >= 2;
		const at = j + run - delim.length;
		const closes = fits && !isSpace(s[at - 1]) && at > i + delim.length && (c !== '_' || !isWord(s[at + delim.length]));
		if (closes) return at;
		j += run;
	}
	return -1;
}

// ── Writing ─────────────────────────────────────────────────────────────────────────────────

/** `[[…]]` with no brackets inside, not followed by `(` or `[` (which would make it a link). */
const WIKI = /^\[\[[^[\]\n]+\]\](?![([])/;
/** The inline HTML the reader turns into marks or nodes, autolinks and comments. */
const MARKUP = /^<(?:\/?(?:u|span|mark|br|details|summary)(?=[\s/>])|(?:https?|mailto):|!--)/i;

/** Text with the characters that would read as Markdown escaped. */
export function escapeText(s: string): string {
	let out = '';
	for (let k = 0; k < s.length; k++) {
		const c = s[k];
		const prev = s[k - 1];
		const next = s[k + 1];
		// A wiki link (`[[Other Note]]`, as Obsidian writes them) reads as text: kept as typed, so it keeps working there.
		const wiki = c === '[' && next === '[' ? WIKI.exec(s.slice(k)) : null;
		// …when nothing inside it would read as Markdown either.
		if (wiki && escapeText(wiki[0].slice(2, -2)) === wiki[0].slice(2, -2)) {
			out += wiki[0];
			k += wiki[0].length - 1;
		} else if (c === '\\' || c === '`' || c === '*' || c === '[' || c === ']') out += '\\' + c;
		else if (c === '_' && !(isWord(prev) && isWord(next))) out += '\\_';
		else if (c === '~' && (prev === '~' || next === '~' || prev === undefined || next === undefined)) out += '\\~';
		// Only a `==` that could open a highlight (`==x`): `a == b` and `===` are left as typed.
		else if (c === '=' && next === '=' && prev !== '=' && s[k + 2] !== '=' && !isSpace(s[k + 2])) out += '\\=';
		// Only a `<` that would read as markup (a tag the reader knows, an autolink, a comment): `<kbd>`, `a<b` and `<me@example.com>` stay as typed.
		else if (c === '<' && MARKUP.test(s.slice(k, k + 12))) out += '\\<';
		else out += c;
	}
	return out;
}

/** Text as a code span, with enough backticks around it. */
export function codeSpan(text: string): string {
	const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((r) => r.length));
	const ticks = '`'.repeat(longest + 1);
	const pad = text.startsWith('`') || text.endsWith('`') || (text.startsWith(' ') && text.endsWith(' ') && text.trim()) ? ' ' : '';
	return `${ticks}${pad}${text}${pad}${ticks}`;
}

/** A link or picture address as Markdown writes it: in `<…>` when it has spaces or brackets. */
export function linkDest(href: string): string {
	return /[\s<>()]/.test(href) ? `<${href.replace(/>/g, '%3E')}>` : href;
}
