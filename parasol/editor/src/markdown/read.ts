/**
 * Markdown in: lines become blocks by the schema's block rules (a paragraph when none takes a
 * line), and a block's text becomes inline nodes by its inline rules. A block indented past the
 * block above it is nested under it: one deeper than the nearest block above with less
 * indent, its rule reading its lines with that indent taken off. What the rules are is the
 * extensions' business (rules.ts); this is the loop that runs them.
 *
 * Each block and inline case lives in the extension that owns its node or mark. It takes
 * what the writer writes and the Markdown people type by hand. What the schema can't hold comes in
 * as text. No DOM or Svelte: this loads in Node.
 */
import type { Mark, Node, Schema } from 'prosemirror-model';
import type { MarkdownInlineReader, MarkdownReader } from '../core/markdown';
import { depthOf, withDepth } from '../model/depth';
import { rulesOf, type Rules } from './rules';
import { bracketClose, delimClose, linkAt, PUNCT, unescape } from './syntax';

/**
 * How a single line break between two lines of text reads. `space` (the default): the lines are one
 * paragraph, joined by a space, as Markdown reads them. `paragraph`: each line is a paragraph of its
 * own and a block's next line (a list row's) is a line break in it, as Obsidian shows a vault whose
 * Strict line breaks setting is off (its default), where notes have one line break between
 * paragraphs. A line that ends in a line break (`\` or two spaces) goes on to the next in both.
 */
export type LineBreaks = 'space' | 'paragraph';

/** How Markdown is read. */
export type ReadOptions = {
	/**
	 * How a single line break reads (LineBreaks). With `paragraph`, each block keeps the blank lines
	 * before it (`gap`) and each line break how its line ended (`lineEnd`), so `writeMarkdown` with
	 * the same `lineBreaks` writes the page back as it was read.
	 */
	lineBreaks?: LineBreaks;
};

/** A line break that ended a line, in joined text, until it becomes a `hard_break` that keeps how (`lineEnd`). */
const LINE_END = '\uE000';

function reader(schema: Schema, rules: Rules, options: ReadOptions = {}): MarkdownReader {
	const eachLine = options.lineBreaks === 'paragraph';
	const md: MarkdownReader = {
		schema,
		blocks: (lines) => readBlocks(lines, md, rules, eachLine),
		inline: (text, marks = []) => readInline(text, marks, md, rules),
		text: (lines) => {
			if (!eachLine) return md.inline(joinLines(lines));
			const ends: string[] = [];
			return withLineEnds(md.inline(joinLines(lines, ends)), ends, schema);
		},
		blockAt: (lines, at) => rules.blocks.find((r) => r.starts(lines, at))?.name ?? null,
		link: linkAt,
		bracketClose,
		unescape,
	};
	return md;
}

/** How a line ends in a line break: `\\` (an odd number of them) or two spaces or more, as written; else null. */
function breakAtEnd(line: string): string | null {
	const slashes = /\\+$/.exec(line)?.[0].length ?? 0;
	if (slashes % 2 === 1) return '\\';
	return / {2,}$/.exec(line)?.[0] ?? null;
}

/**
 * The lines of one paragraph (or list row) as one line: `\` or two spaces at a line's end is a
 * `<br>`. With `ends` (`lineBreaks: 'paragraph'`), any other line's end is a line break too, and
 * each one is LINE_END, how its line ended going in `ends` (`''` for a bare one).
 */
function joinLines(lines: string[], ends?: string[]): string {
	let joined = '';
	lines.forEach((raw, k) => {
		const line = raw.replace(/^\s+/, '');
		if (k === lines.length - 1) return void (joined += line.replace(/\s+$/, ''));
		const end = breakAtEnd(line);
		const text = end === '\\' ? line.slice(0, -1) : line.replace(/\s+$/, '');
		if (ends) {
			ends.push(end ?? '');
			joined += text + LINE_END;
		} else joined += text + (end ? '<br>' : ' ');
	});
	return joined;
}

/** Inline nodes with each LINE_END in their text a `hard_break` that keeps how its line ended (`lineEnd`). */
function withLineEnds(nodes: Node[], ends: string[], schema: Schema): Node[] {
	if (!ends.length) return nodes;
	const br = schema.nodes.hard_break;
	let n = 0;
	const out: Node[] = [];
	for (const node of nodes) {
		if (!node.isText || !node.text!.includes(LINE_END)) {
			// One the inline rules took whole (a picture's alt text): a space, as a line's end reads in Markdown.
			out.push(node.isText ? node : node.type.create(JSON.parse(JSON.stringify(node.attrs).replaceAll(LINE_END, ' ')), node.content, node.marks));
			continue;
		}
		node.text!.split(LINE_END).forEach((part, k) => {
			if (k) {
				const end = ends[n++] ?? '';
				out.push(br ? br.create('lineEnd' in (br.spec.attrs ?? {}) ? { lineEnd: end } : null) : schema.text(' '));
			}
			if (part) out.push(schema.text(part, node.marks));
		});
	}
	return out;
}

/** Inline Markdown as text and inline nodes, each carrying `active` plus the marks found. */
function readInline(s: string, active: readonly Mark[], md: MarkdownReader, rules: Rules): Node[] {
	const out: Node[] = [];
	let text = '';
	const flush = () => {
		if (text) out.push(md.schema.text(text, active));
		text = '';
	};
	const here: MarkdownInlineReader = {
		...md,
		marks: active,
		wrap: (inner, mark) => readInline(inner, mark.addToSet(active), md, rules),
		closer: delimClose,
	};

	for (let i = 0; i < s.length; ) {
		const c = s[i];
		if (c === '\\' && i + 1 < s.length && PUNCT.test(s[i + 1])) {
			text += s[i + 1];
			i += 2;
			continue;
		}
		let took = false;
		for (const rule of rules.inline.get(c) ?? []) {
			const got = rule.parse(s, i, here);
			if (!got) continue;
			if (got.nodes) {
				flush();
				out.push(...got.nodes);
			}
			if (got.text) text += got.text;
			i += Math.max(1, got.length);
			took = true;
			break;
		}
		if (took) continue;
		text += c;
		i++;
	}
	flush();
	return out;
}

/** How far in a line starts: its leading spaces, a tab as four. */
function indentOf(line: string): number {
	let width = 0;
	for (const c of line) {
		if (c === ' ') width++;
		else if (c === '\t') width += 4;
		else break;
	}
	return width;
}

/** The line with up to `indent` of its leading spaces (a tab as four) taken off. */
function dedent(line: string, indent: number): string {
	let width = 0;
	let k = 0;
	while (k < line.length && width < indent && (line[k] === ' ' || line[k] === '\t')) width += line[k++] === '\t' ? 4 : 1;
	return line.slice(k);
}

/**
 * One block at `lines[at]`: what its rule (or a paragraph) makes of it, and how many lines it took.
 * With `eachLine`, a paragraph is one line, and the lines after one that ends in a line break.
 */
function readBlock(lines: string[], at: number, md: MarkdownReader, rules: Rules, eachLine = false): { nodes: Node[]; lines: number } {
	for (const rule of rules.blocks) {
		if (!rule.starts(lines, at)) continue;
		const got = rule.parse(lines, at, md);
		if (!got) continue;
		return { nodes: got.node ? (Array.isArray(got.node) ? got.node : [got.node]) : [], lines: Math.max(1, got.lines) };
	}
	// A paragraph: lines up to a blank one or one that starts a block.
	const para: string[] = [lines[at]];
	let i = at + 1;
	for (; i < lines.length && lines[i].trim() && !md.blockAt(lines, i) && (!eachLine || breakAtEnd(lines[i - 1].trimStart()) !== null); i++) para.push(lines[i]);
	const content = md.text(para);
	const { paragraph } = md.schema.nodes;
	return { nodes: content.length && paragraph ? [paragraph.create(null, content)] : [], lines: i - at };
}

/** The block with `gap`, the blank lines before it as read, where its type keeps them. */
const withGap = (node: Node, gap: number): Node => ('gap' in (node.type.spec.attrs ?? {}) && node.attrs.gap !== gap ? node.type.create({ ...node.attrs, gap }, node.content, node.marks) : node);

function readBlocks(lines: string[], md: MarkdownReader, rules: Rules, eachLine = false): Node[] {
	const out: Node[] = [];
	/** The indents of the blocks above that are still open (the ones a block can nest under), outermost first. */
	const open: number[] = [];
	/** Blank lines since the last block. */
	let blank = 0;
	/** The blocks read, each with the blank lines before it kept when `eachLine` (none before the first). */
	const add = (nodes: Node[]) => {
		const gap = blank;
		blank = 0;
		if (eachLine && out.length && nodes.length) nodes = [withGap(nodes[0], gap), ...nodes.slice(1)];
		out.push(...nodes);
	};
	for (let i = 0; i < lines.length; ) {
		if (!lines[i].trim()) {
			blank++;
			i++;
			continue;
		}
		const indent = indentOf(lines[i]);
		while (open.length && open[open.length - 1] >= indent) open.pop();
		const depth = open.length;
		open.push(indent);
		if (!indent) {
			const got = readBlock(lines, i, md, rules, eachLine);
			add(got.nodes);
			i += got.lines;
			continue;
		}
		// An indented block reads from its own lines, up to the first one indented less, with its indent off.
		let end = i + 1;
		while (end < lines.length && (!lines[end].trim() || indentOf(lines[end]) >= indent)) end++;
		const got = readBlock(
			lines.slice(i, end).map((line) => dedent(line, indent)),
			0,
			md,
			rules,
			eachLine,
		);
		add(got.nodes.map((node) => withDepth(node, depth + depthOf(node))));
		i += got.lines;
	}
	return out;
}

const split = (text: string) => text.replace(/\r\n?/g, '\n').split('\n');

/** Markdown text as blocks of `schema` (by its extensions' rules), or null when there are none. `options`: how it reads (ReadOptions). */
export function markdownToNodes(text: string, schema: Schema, options: ReadOptions = {}): Node[] | null {
	const blocks = reader(schema, rulesOf(schema), options).blocks(split(text));
	return blocks.length ? blocks : null;
}

/**
 * One paragraph's inline Markdown (a list row's text, a table cell, a toggle's summary) as text and
 * inline nodes of `schema`, by its inline rules. Nothing is read as a block: `# x` and `1. x` stay
 * text as written. Lines are joined as a paragraph's are (`\` or two spaces at a line's end is a
 * line break), and spaces at either end are dropped.
 */
export function inlineMarkdown(text: string, schema: Schema): Node[] {
	return text ? reader(schema, rulesOf(schema)).text(split(text)) : [];
}

/**
 * A Markdown page as a document of `schema`. Empty Markdown is an empty page (one empty paragraph).
 * Pictures and links keep only safe addresses: an SVG `data:` picture, a `javascript:` link and the
 * like are left out (a console warning in development names a picture); see extensions/media/markdown.ts.
 * `options`: how it reads (ReadOptions); `{ lineBreaks: 'paragraph' }` reads a note from an
 * Obsidian vault as Obsidian shows it, for `writeMarkdown` with the same option to write back.
 */
export function fromMarkdown(text: string, schema: Schema, options: ReadOptions = {}): Node {
	const blocks = markdownToNodes(text, schema, options) ?? [schema.nodes.paragraph.create()];
	// The page as it will be written (footnotes' text last, as Markdown's readers draw it), so a
	// footnote written mid-page shows at the end, where saving puts it.
	return rulesOf(schema).prepare.reduce((doc, prepare) => prepare(doc), schema.topNodeType.create(null, blocks));
}
