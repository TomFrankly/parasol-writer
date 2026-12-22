/**
 * A paragraph in Markdown: its text, a line break as `\` at the end of the line, each line kept
 * from reading as a block of its own (`\# not a heading`). Reading one is the reader's fallback
 * (markdown/read.ts): lines no block rule takes. Lines a page has no block for (raw HTML, math, a
 * reference definition) are a paragraph holding them as written (markdown/verbatim.ts).
 */
import type { Node } from 'prosemirror-model';
import type { MarkdownRules, MarkdownWriter } from '../../core/markdown';
import { verbatimRule, writeVerbatim } from '../../markdown/verbatim';

/** A line under a paragraph that makes it a heading (`===`): kept text with a `\`. */
const UNDERLINE = /^ {0,3}(?:={2,}|-{3,})\s*$/;

/** True when the line this paragraph starts on comes right under another paragraph's. */
const under = (md: MarkdownWriter) => md.index > 0 && md.parent.child(md.index - 1).type.name === 'paragraph';

function writeParagraph(node: Node, md: MarkdownWriter): string {
	const source = writeVerbatim(node, md);
	if (source !== null) return source;
	const lines = md.inline(node).split('\n');
	return lines.map((line, k) => (UNDERLINE.test(line) && (k || under(md)) ? line.replace(/^(\s*)/, '$1\\') : md.escapeLine(line))).join('\n');
}

export const paragraphMarkdown: MarkdownRules = {
	blocks: [verbatimRule],
	write: { paragraph: writeParagraph },
};
