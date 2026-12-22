/**
 * Markdown a page has no block for, kept as it is written: raw HTML, display math (`$$`), a
 * container directive's fences (`:::warning`), reference definitions (`[a]: https://…`) and front
 * matter. Each is a paragraph holding its source, line for line (a line break whose `lineEnd` is
 * `''` between two lines), nothing in it read as Markdown, and written back the same.
 *
 * One is known by its text alone, when it's read and when it's written: a paragraph that would read
 * back as itself this way is written as it stands, whoever typed it; any other has its first
 * character escaped. In a container (a toggle, a column) a fence or a `<details …>` is written as it
 * stands only with the one that ends it beside it, so it never ends (or swallows) the container.
 */
import type { Node, Schema } from 'prosemirror-model';
import type { MarkdownBlockRule, MarkdownWriter } from '../core/markdown';
import { depthOf } from '../model/depth';
import { rulesOf } from './rules';
import { unescape } from './syntax';

/** Tags whose lines run to their closing one, blank lines and all. */
const RAW = /^<(pre|script|style|textarea)(?=[\s>]|$)/i;
/** The tags that start a block of HTML (CommonMark's list), which runs to a blank line. */
const BLOCK =
	/^<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?=[\s>]|\/>|$)/i;
/** Any other tag alone on its line (`<img src="a.png">`, `<picture>`), but for the inline ones the page reads. */
const ALONE = /^<(?!\/?(?:u|span|mark|br)[\s/>])(?:[a-z][\w-]*(?:\s+[\w:@.-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?|\/[a-z][\w-]*\s*)>\s*$/i;
/** A container directive's first line (`:::warning{title="x"}`, `::: tip`) and its last. */
export const CONTAINER_OPEN = /^ {0,3}:{3,}[ \t]*[A-Za-z{]/;
const CONTAINER_CLOSE = /^ {0,3}:{3,}[ \t]*$/;
/** A `<details>` or `</details>`, and one that ends on its own line. */
const DETAILS = /^ {0,3}<details(?=[\s>])/i;
const DETAILS_END = /<\/details>\s*$/i;

/** `[label]: address "title"`, a reference's address. The address must look like one, so `[Note]: call Ann` stays text. */
const DEFINITION = /^ {0,3}\[(?!\^)((?:\\.|[^\\[\]])+)\]:[ \t]*(?:<([^<>]*)>|([^\s<]\S*))(?:[ \t]+("[^"]*"|'[^']*'|\([^()]*\)))?[ \t]*$/;
const ADDRESS = /[/.#:?@]/;

export type Definition = { label: string; href: string; title: string | null };

/** The reference definition on this line, or null. */
export function definitionAt(line: string): Definition | null {
	const m = DEFINITION.exec(line);
	if (!m || !m[1].trim()) return null;
	const href = unescape(m[2] ?? m[3]);
	if (m[2] === undefined && !m[4] && !ADDRESS.test(href)) return null;
	return { label: m[1], href, title: m[4] ? m[4].slice(1, -1) : null };
}

/** A label as references are matched: any case, any run of spaces. */
export const labelKey = (label: string): string => label.trim().replace(/\s+/g, ' ').toLowerCase();

/** The first line at or after `from` that `ends`, or -1. */
const lineWith = (lines: readonly string[], from: number, ends: (line: string) => boolean): number => {
	for (let i = from; i < lines.length; i++) if (ends(lines[i])) return i;
	return -1;
};

/** How many lines from `at` are kept as they're written, as one paragraph; 0 when the line is anything else. */
export function verbatimLines(lines: readonly string[], at: number): number {
	const line = lines[at] ?? '';
	const s = line.replace(/^ {0,3}/, '');
	const c = s[0];
	if (c !== '<' && c !== '$' && c !== ':' && c !== '[') return 0;
	if (c === ':') return CONTAINER_OPEN.test(line) || CONTAINER_CLOSE.test(line) ? 1 : 0;
	// To the next blank line.
	const paragraph = () => {
		const end = lineWith(lines, at + 1, (l) => !l.trim());
		return (end < 0 ? lines.length : end) - at;
	};
	if (c === '$') {
		if (!s.startsWith('$$')) return 0;
		const own = s.trimEnd();
		if (own.length > 4 && own.endsWith('$$')) return own.indexOf('$$', 2) === own.length - 2 ? 1 : 0;
		if (own.indexOf('$$', 2) >= 0) return 0;
		const end = lineWith(lines, at + 1, (l) => !l.trim() || l.includes('$$'));
		return end > 0 && /^[^$]*\$\$\s*$/.test(lines[end]) ? end - at + 1 : 0;
	}
	if (c === '[') {
		let n = 0;
		while (definitionAt(lines[at + n] ?? '')) n++;
		// It can't come right under a line of text: there it's more of that text.
		return n && (at === 0 || !lines[at - 1].trim() || lines[at - 1].trimStart()[0] === '#') ? n : 0;
	}
	if (s.startsWith('<!--')) {
		const end = lineWith(lines, at, (l) => l.includes('-->'));
		return end < 0 ? 0 : end - at + 1;
	}
	const raw = RAW.exec(s);
	if (raw) {
		const end = lineWith(lines, at, (l) => /<\/(?:pre|script|style|textarea)>/i.test(l));
		return end < 0 ? paragraph() : end - at + 1;
	}
	// A `</details>` alone ends what's before it, and nothing more.
	if (/^<\/details>\s*$/i.test(s)) return 1;
	if (BLOCK.test(s)) return paragraph();
	return ALONE.test(s) && (at === 0 || !lines[at - 1].trim()) ? paragraph() : 0;
}

/** Lines as the paragraph that keeps them, or null in a schema that can't break a line. */
export function verbatimParagraph(schema: Schema, lines: readonly string[]): Node | null {
	const { paragraph, hard_break: br } = schema.nodes;
	if (!paragraph || (!br && lines.length > 1)) return null;
	const content: Node[] = [];
	lines.forEach((line, k) => {
		if (k) content.push(br.create('lineEnd' in (br.spec.attrs ?? {}) ? { lineEnd: '' } : null));
		if (line) content.push(schema.text(line));
	});
	return paragraph.create(null, content);
}

export const VERBATIM = 'verbatim';

export const verbatimRule: MarkdownBlockRule = {
	name: VERBATIM,
	// 25: after everything with a block of its own that starts the same way (a comment, columns, a
	// toggle, a footnote), before tables and lists.
	priority: 25,
	starts: (lines, at) => verbatimLines(lines, at) > 0,
	parse(lines, at, md) {
		const n = verbatimLines(lines, at);
		const node = n ? verbatimParagraph(md.schema, lines.slice(at, at + n)) : null;
		return node && { node, lines: n };
	},
};

/** How many lines of front matter a file starts with (`---`, its keys, `---`), or 0. */
export function frontMatterLines(lines: readonly string[]): number {
	if (!/^---[ \t]*$/.test(lines[0] ?? '') || !/^(?:#.*|["']?[\w-][^:]*:(?:[ \t].*)?)$/.test(lines[1] ?? '')) return 0;
	return lineWith(lines, 1, (l) => /^(?:---|\.\.\.)[ \t]*$/.test(l)) + 1;
}

/** A paragraph's source, line for line, or null when it holds more than text and line breaks. */
function sourceOf(node: Node): string | null {
	let source = '';
	for (let i = 0; i < node.childCount; i++) {
		const child = node.child(i);
		if (child.marks.length) return null;
		if (child.isText) source += child.text;
		else if (child.type.name === 'hard_break') source += '\n';
		else return null;
	}
	return source;
}

/** What a paragraph of these lines opens and leaves open, or closes: a directive's fence or a `<details …>`. */
function fenceOf(node: Node): { opens: boolean; kind: string } | null {
	const first = node.type.name === 'paragraph' ? node.firstChild : null;
	const text = first?.isText ? first.text! : '';
	if (CONTAINER_OPEN.test(text)) return { opens: true, kind: ':' };
	if (CONTAINER_CLOSE.test(text)) return { opens: false, kind: ':' };
	if (DETAILS.test(text)) return DETAILS_END.test(node.textContent) ? null : { opens: true, kind: '<' };
	return /^ {0,3}<\/details>\s*$/i.test(text) ? { opens: false, kind: '<' } : null;
}

const pairs = new WeakMap<Node, Set<Node>>();
/** The paragraphs of a container that open or close something the container also closes or opens. */
function paired(parent: Node): Set<Node> {
	let out = pairs.get(parent);
	if (out) return out;
	out = new Set();
	const open: { node: Node; kind: string }[] = [];
	for (let i = 0; i < parent.childCount; i++) {
		const node = parent.child(i);
		const fence = fenceOf(node);
		if (!fence) continue;
		if (fence.opens) open.push({ node, kind: fence.kind });
		else {
			const last = open[open.length - 1];
			if (last?.kind !== fence.kind || depthOf(last.node) !== depthOf(node)) continue;
			open.pop();
			out.add(last.node).add(node);
		}
	}
	pairs.set(parent, out);
	return out;
}

/** The paragraph's text as it stands, when that reads back as this same paragraph; else null (write it escaped). */
export function writeVerbatim(node: Node, md: MarkdownWriter): string | null {
	const text = node.firstChild?.isText ? node.firstChild.text! : '';
	if (!/^ {0,3}(?:[<[]|\$\$|:::|---)/.test(text)) return null;
	const source = sourceOf(node);
	if (source === null) return null;
	const lines = source.split('\n');
	if (text.startsWith('---')) return md.index === 0 && md.parent.type === md.parent.type.schema.topNodeType && frontMatterLines(lines) === lines.length ? source : null;
	if (verbatimLines(lines, 0) !== lines.length || rulesOf(md.schema).blocks.find((r) => r.starts(lines, 0))?.name !== VERBATIM) {
		// `</details>` has a rule of its own, which leaves it text.
		if (!/^ {0,3}<\/details>\s*$/i.test(source)) return null;
	}
	if (md.parent.type === md.parent.type.schema.topNodeType) return source;
	// A line further down that a container round it would take for a fence of its own.
	if (lines.some((line, k) => k && /^ {0,3}(?:`{3}|~{3}|:{3}|<\/?details[\s>])/i.test(line))) return null;
	return fenceOf(node) && !paired(md.parent).has(node) ? null : source;
}

/** The reference definitions among these blocks, by label. */
export function definitionsIn(parent: Node): Map<string, Definition> {
	const out = new Map<string, Definition>();
	parent.forEach((node) => {
		if (node.type.name !== 'paragraph' || node.firstChild?.text?.trimStart()[0] !== '[') return;
		const lines = sourceOf(node)?.split('\n') ?? [];
		if (lines.length && lines.every(definitionAt)) for (const line of lines) addDefinition(out, line);
	});
	return out;
}

/** Keeps the definition on this line, unless its label has one already (the first counts). */
export function addDefinition(all: Map<string, Definition>, line: string): void {
	const def = definitionAt(line);
	if (def && !all.has(labelKey(def.label))) all.set(labelKey(def.label), def);
}
