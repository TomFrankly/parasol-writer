/**
 * Flat lists in Markdown: `- `, `1. `, `- [ ] ` / `- [x] `, one row a block. Rows of one list have
 * no blank line between them; a list of another kind starts after one. A row's text goes on over
 * lines that start no block of their own. The indent is the reader's and writer's, as for any
 * nested block: a block nested under a row lines up with the row's text (`column`).
 *
 * Reading takes `*` and `+` bullets, `1)`, tabs and any indent: a row is one deeper than the
 * nearest block above it with less indent.
 */
import type { Node } from 'prosemirror-model';
import type { MarkdownRules, MarkdownWriter } from '../../core/markdown';
import { depthOf, nests } from '../../model/depth';

const LIST = /^(\s*)([-*+]|\d{1,9}[.)])(?:[ \t]+(.*)|[ \t]*)$/;
const ROW = 'flat_list_item';

type Layout = { marker: string; tight: boolean };
const layouts = new WeakMap<Node, Layout[]>();

/** Each row's marker and whether it goes on the list above it, for the rows of one container. */
function layoutOf(parent: Node): Layout[] {
	let out = layouts.get(parent);
	if (out) return out;
	out = [];
	/** Per depth: the count of a numbered list. */
	const counts: number[] = [];
	let prevList = false;
	let prevKind = '';
	parent.forEach((node, _o, index) => {
		const depth = depthOf(node);
		if (node.type.name !== ROW) {
			// A block at a row's depth or above ends its count; one nested deeper leaves it going (model/flat.ts listOrdinals).
			counts.length = nests(node) ? Math.min(counts.length, depth) : 0;
			prevList = false;
			return;
		}
		counts.length = Math.min(counts.length, depth + 1);
		const kind = String(node.attrs.kind);
		counts[depth] = kind === 'ordered' ? (counts[depth] ?? 0) + 1 : 0;
		const marker = kind === 'ordered' ? `${counts[depth]}. ` : kind === 'todo' ? (node.attrs.checked ? '- [x] ' : '- [ ] ') : '- ';
		// A list of another kind starts after a blank line, as a list of its own.
		const tight = prevList && (depth > 0 || kind === prevKind);
		out![index] = { marker, tight };
		prevList = true;
		if (!depth) prevKind = kind;
	});
	layouts.set(parent, out);
	return out;
}

const markerOf = (md: MarkdownWriter) => layoutOf(md.parent)[md.index]?.marker ?? '- ';

function writeRow(node: Node, md: MarkdownWriter): string {
	const marker = markerOf(md);
	// A line break goes on to a line indented under the row's text.
	const pad = ' '.repeat(marker.length);
	const text = md
		.inline(node)
		.split('\n')
		.map((l, k) => (k ? pad + md.escapeLine(l) : l))
		.join('\n');
	return `${marker}${text}`.trimEnd();
}

export const listMarkdown: MarkdownRules = {
	blocks: [
		{
			name: 'list',
			// 10: the last block rule, so a rule (`- - -`) or a table that starts like a row is read as that.
			priority: 10,
			starts: (lines, at) => LIST.test(lines[at]),
			// `1\.` and `\-` keep a line text.
			escape: (line) => (/^\s*\d/.test(line) ? line.replace(/^(\s*\d+)/, '$1\\') : line.replace(/^(\s*)/, '$1\\')),
			parse(lines, at, md) {
				const item = LIST.exec(lines[at])!;
				let body = item[3] ?? '';
				const todo = /^\[([ xX])\](?:[ \t]+|$)/.exec(body);
				if (todo) body = body.slice(todo[0].length);
				const text = [body];
				let i = at + 1;
				for (; i < lines.length && lines[i].trim() && !md.blockAt(lines, i); i++) text.push(lines[i]);
				const kind = todo ? 'todo' : /\d/.test(item[2]) ? 'ordered' : 'bullet';
				return { node: md.schema.nodes[ROW].create({ kind, checked: !!todo && todo[1] !== ' ' }, md.text(text)), lines: i - at };
			},
		},
	],
	write: { [ROW]: writeRow },
	// A to-do's children line up under its text past the `- `, not past the box.
	column: { [ROW]: (node, md) => (node.attrs.kind === 'todo' ? 2 : markerOf(md).length) },
	tight: (node, md) => node.type.name === ROW && !!layoutOf(md.parent)[md.index]?.tight,
};
