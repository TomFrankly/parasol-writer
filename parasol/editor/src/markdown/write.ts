/**
 * Markdown out: each block by its extension's writer, a blank line between blocks (none where a
 * rule says they're tight: the rows of one list, footnotes), and each block's text with its marks
 * opened and closed only where they change. A nested block has every line indented under
 * the text of the block it's nested in. A copy puts this on the clipboard as plain text
 * (extensions/clipboard); a page kept as a `.md` file is written with it.
 *
 * Each node's and mark's case lives in the extension that owns it. No DOM or Svelte.
 */
import type { Mark, Node } from 'prosemirror-model';
import type { MarkdownMarkWriter, MarkdownWriter } from '../core/markdown';
import { depthOf } from '../model/depth';
import { isTight, rulesOf, type Rules } from './rules';
import { attributesAt } from './attributes';
import { codeSpan, escapeText, linkDest } from './syntax';
import type { LineBreaks } from './read';

/** How Markdown is written. */
export type WriteOptions = {
	/** Blocks' Markdown kept by node (a WeakMap of the caller's own), so a block that didn't change isn't written again. */
	cache?: WeakMap<Node, string>;
	/**
	 * How the page reads its single line breaks (LineBreaks, as `fromMarkdown` read it). With
	 * `paragraph`, each block keeps the blank lines it was read with (`gap`), and two paragraphs
	 * with none kept (one added in the editor) go on the next line, as Obsidian writes them; a
	 * blank line still goes where one line break would join two blocks (a paragraph under a list
	 * row, or `---` under a paragraph, which reads as a heading). A line break keeps how its line
	 * ended (`lineEnd`): `\`, two spaces, or in a list row a new line of its own.
	 */
	lineBreaks?: LineBreaks;
};

const NONE: MarkdownMarkWriter = { open: '', close: '', rank: 1000 };

/** A `\` before a line's first character that isn't a space. */
const backslash = (line: string) => line.replace(/^(\s*)/, '$1\\');

type Piece = { text: string; marks: Mark[]; code: boolean; raw?: boolean } | { br: true; end: unknown };

/**
 * A line break as written: `br`, or where a block's line breaks are `\` and a new line, how the
 * line ended where it was read (`lineEnd`): `\`, spaces, or (with `eachLine`, in a block other
 * than a paragraph, where it would end the paragraph) a new line alone.
 */
function lineEnd(end: unknown, br: string, block: Node, eachLine: boolean): string {
	if (br !== '\\\n' || typeof end !== 'string') return br;
	if (/^ {2,}$/.test(end)) return end + '\n';
	return end === '' && eachLine && block.type.name !== 'paragraph' ? '\n' : br;
}

/**
 * A block's inline content as Markdown. `br` is what a line break becomes: a backslash and a new
 * line, or `<br>` where a line can't break (a heading).
 */
function writeInline(block: Node, br: string, md: MarkdownWriter, rules: Rules, eachLine = false): string {
	const mw = (m: Mark) => rules.marks.get(m.type.name) ?? NONE;
	const sorted = (ms: readonly Mark[]) => [...ms].sort((a, b) => mw(a).rank - mw(b).rank);
	const flanked = (m: Mark) => !!mw(m).flanked;
	const children: Node[] = [];
	block.forEach((c) => children.push(c));
	const pieces: Piece[] = [];
	children.forEach((node, k) => {
		const write = rules.write.get(node.type.name);
		if (!node.isText) {
			if (!write && (node.type.name === 'hard_break' || node.type.spec.linebreakReplacement)) return void pieces.push({ br: true, end: node.attrs.lineEnd });
			// An inline node with no writer is written as its text.
			if (!write) return void pieces.push({ text: node.textContent, marks: sorted(node.marks), code: false });
			const text = write(node, md);
			// A piece that is a link of its own (a mention) can't sit inside one; a picture can (`linkable`: `[![a](b)](c)`).
			const marks = /\]\(/.test(text) && !node.type.spec.linkable ? node.marks.filter((m) => m.type.name !== 'link') : node.marks;
			return void pieces.push({ text, marks: sorted(marks), code: false, raw: true });
		}
		const ms = sorted(node.marks);
		const code = ms.some((m) => mw(m).span);
		const text = node.text ?? '';
		if (code) return void pieces.push({ text, marks: ms, code });
		// Spaces at the edge of a bold run go outside it, unless the bold goes on past them.
		const before = children[k - 1]?.marks ?? [];
		const after = children[k + 1]?.marks ?? [];
		const keep = (side: readonly Mark[]) => ms.filter((m) => !flanked(m) || m.isInSet(side));
		const lead = /^\s*/.exec(text)![0];
		const trail = text.length > lead.length ? /\s*$/.exec(text)![0] : '';
		const core = text.slice(lead.length, text.length - trail.length);
		if (lead) pieces.push({ text: lead, marks: keep(before), code });
		if (core) pieces.push({ text: core, marks: ms, code });
		if (trail) pieces.push({ text: trail, marks: keep(after), code });
	});

	let out = '';
	let stack: Mark[] = [];
	const open = (m: Mark) => {
		const o = mw(m).open;
		return typeof o === 'string' ? o : o(m);
	};
	const close = (m: Mark) => {
		const c = mw(m).close;
		return typeof c === 'string' ? c : c(m, md);
	};
	const closeTo = (n: number) => {
		while (stack.length > n) out += close(stack.pop()!);
	};
	/** A `!` written as text right before a `[` would read back as a picture (`![a](b)`): it's escaped. */
	const add = (next: string) => {
		if (next[0] === '[' && /(^|[^\\])(\\\\)*!$/.test(out)) out = out.slice(0, -1) + '\\!';
		out += next;
	};
	for (const p of pieces) {
		if ('br' in p) {
			closeTo(0);
			out += lineEnd(p.end, br, block, eachLine);
			continue;
		}
		// Marks already open stay open (in the order they were opened); new ones open inside them.
		const fresh = sorted(p.marks.filter((m) => !m.isInSet(stack)));
		let want: Mark[];
		if (!p.code && !p.text.trim()) {
			// Spaces never open or reopen bold and the like: they keep what's open, or drop it.
			let n = 0;
			while (n < stack.length && stack[n].isInSet(p.marks)) n++;
			want = [...stack.slice(0, n), ...fresh.filter((m) => !flanked(m))];
		} else want = [...stack.filter((m) => m.isInSet(p.marks)), ...fresh];
		let same = 0;
		while (same < stack.length && same < want.length && stack[same].eq(want[same])) same++;
		closeTo(same);
		for (const m of want.slice(same)) {
			add(open(m));
			stack.push(m);
		}
		// Text that would read as the attribute block of the link before it (`[a](b){x=1}`) keeps its brace as text.
		if (!p.code && !p.raw && p.text[0] === '{' && /\) ?$/.test(out) && attributesAt(p.text, 0)) out += '\\';
		add(p.code ? codeSpan(p.text) : p.raw ? p.text : escapeText(p.text));
		// A code span is written whole: close it straight away so the next piece opens its own.
		if (p.code) stack = stack.filter((m) => !mw(m).span);
	}
	closeTo(0);
	return out;
}

/** Every line but an empty one moved in by `indent` spaces. */
const indented = (text: string, indent: number) => {
	const pad = ' '.repeat(indent);
	return text
		.split('\n')
		.map((line) => (line ? pad + line : line))
		.join('\n');
};

/** Blocks after which a paragraph on the next line is a block of its own (after a list row it would be the row's text). */
const ENDS_ON_ITS_LINE = new Set(['paragraph', 'heading', 'horizontal_rule', 'code_block']);

/**
 * With `lineBreaks: 'paragraph'`, the blank lines between `prev` and `node`: the ones `node` was
 * read with (`gap`), else none between two paragraphs or tight blocks (a list's rows) and one
 * between others; and one where no blank line would join them (a paragraph under a list row, `---`
 * under a paragraph).
 */
function blankLines(prev: Node, node: Node, tight: boolean): number {
	const kept = typeof node.attrs.gap === 'number' && node.attrs.gap >= 0 ? Math.floor(node.attrs.gap) : null;
	const blanks = kept ?? (tight || (prev.type.name === 'paragraph' && node.type.name === 'paragraph') ? 0 : 1);
	if (blanks || tight) return blanks;
	const joins = node.type.name === 'paragraph' ? !ENDS_ON_ITS_LINE.has(prev.type.name) : node.type.name === 'horizontal_rule' && prev.type.name === 'paragraph';
	return joins ? 1 : 0;
}

/**
 * The blocks of a document (or a container): a blank line between blocks, none between tight ones
 * (with `eachLine`, the blank lines each was read with: blankLines), and a nested block indented to
 * where the blocks under the one it's nested in start (its rule's `column`, else two spaces in).
 */
function writeBlocks(parent: Node, base: MarkdownWriter, rules: Rules, cache?: WeakMap<Node, string>, eachLine = false): string {
	let out = '';
	/** The block written last. */
	let prev: Node | null = null;
	/** Per depth: where the blocks nested under the open block at that depth start. */
	const columns: number[] = [];
	parent.forEach((node, _offset, index) => {
		const md: MarkdownWriter = { ...base, parent, index };
		const depth = Math.min(depthOf(node), columns.length);
		const indent = depth ? columns[depth - 1] : 0;
		columns.length = depth;
		columns[depth] = indent + (rules.column.get(node.type.name)?.(node, md) ?? 2);
		const write = rules.write.get(node.type.name);
		const text = !write ? node.textContent : cache ? writeCached(node, base, parent, index, write, cache) : write(node, md);
		if (!text) return;
		if (prev) out += eachLine ? '\n'.repeat(1 + blankLines(prev, node, isTight(rules, node, md))) : isTight(rules, node, md) ? '\n' : '\n\n';
		out += indent ? indented(text, indent) : text;
		prev = node;
	});
	return out;
}

/**
 * A block's Markdown from the cache, or written and kept there. Nodes never change, so a block
 * that is the same node is the same Markdown, unless its writer looked at where it sits (a list
 * row's number reads `md.parent` and `md.index`): that block is written every time.
 */
function writeCached(node: Node, base: MarkdownWriter, parent: Node, index: number, write: (node: Node, md: MarkdownWriter) => string, cache: WeakMap<Node, string>): string {
	const hit = cache.get(node);
	if (hit !== undefined) return hit;
	let placed = false;
	const md: MarkdownWriter = {
		...base,
		get parent() {
			placed = true;
			return parent;
		},
		get index() {
			placed = true;
			return index;
		},
	};
	const text = write(node, md);
	if (!placed) cache.set(node, text);
	return text;
}

function writer(parent: Node, cache?: WeakMap<Node, string>, eachLine = false): { md: MarkdownWriter; rules: Rules } {
	const schema = parent.type.schema;
	const rules = rulesOf(schema);
	const md: MarkdownWriter = {
		schema,
		inline: (block, br = '\\\n') => writeInline(block, br, md, rules, eachLine),
		blocks: (p) => writeBlocks(p, md, rules, cache, eachLine),
		escapeLine(line) {
			const rule = rules.blocks.find((r) => r.starts([line], 0));
			return !rule ? line : rule.escape ? rule.escape(line) : backslash(line);
		},
		escape: escapeText,
		dest: linkDest,
		parent,
		index: 0,
	};
	return { md, rules };
}

/** Blocks (a document's, or a container's) as Markdown, with no new line at the end. A document's footnotes go last. `options`: WriteOptions. */
export function toMarkdown(parent: Node, options: WriteOptions = {}): string {
	const { md, rules } = writer(parent, options.cache, options.lineBreaks === 'paragraph');
	const top = parent.type === parent.type.schema.topNodeType;
	const ready = top ? rules.prepare.reduce((doc, prepare) => prepare(doc), parent) : parent;
	return md.blocks(ready);
}

/** A document as a Markdown page: ending in a new line, or empty for an empty page. `options`: WriteOptions. */
export function writeMarkdown(doc: Node, options: WriteOptions = {}): string {
	const md = toMarkdown(doc, options);
	return md ? md + '\n' : '';
}

/** Blocks' Markdown kept by node for `writeMarkdownCached`, one per `lineBreaks`: a block lives as long as some document holds it. */
const blockCache = new WeakMap<Node, string>();
const lineCache = new WeakMap<Node, string>();

/**
 * `writeMarkdown`, writing again only the blocks that changed since an earlier call: an
 * editor's next document shares every untouched block node with the one before, so a save after
 * typing in one paragraph writes that paragraph (and any list row, whose number depends on its
 * neighbours). The same text as `writeMarkdown` gives. `toMarkdown(parent, { cache })` and
 * `writeMarkdown(doc, { cache })` take a cache of the caller's own (a WeakMap). `options.lineBreaks`: as for `writeMarkdown`.
 */
export function writeMarkdownCached(doc: Node, options: Pick<WriteOptions, 'lineBreaks'> = {}): string {
	const paragraphs = options.lineBreaks === 'paragraph';
	return writeMarkdown(doc, { cache: paragraphs ? lineCache : blockCache, lineBreaks: options.lineBreaks });
}
