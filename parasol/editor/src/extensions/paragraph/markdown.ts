/**
 * A paragraph in Markdown: its text, a line break as `\` at the end of the line, each line kept
 * from reading as a block of its own (`\# not a heading`). Reading one is the reader's fallback
 * (markdown/read.ts): lines no block rule takes.
 */
import type { MarkdownRules } from '../../core/markdown';

export const paragraphMarkdown: MarkdownRules = {
	write: {
		paragraph: (node, md) => md.inline(node).split('\n').map(md.escapeLine).join('\n'),
	},
};
