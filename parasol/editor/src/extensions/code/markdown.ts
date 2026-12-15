/**
 * Code blocks in Markdown: a ``` fence (longer when the code holds one), with the block's language
 * after it (```ts). Reading takes ~~~ fences too; the info string's first word is the language.
 *
 * The language is kept as written; tidying it is the code extension's languages' job.
 */
import type { MarkdownRules } from '../../core/markdown';

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

export const codeMarkdown: MarkdownRules = {
	blocks: [
		{
			name: 'code',
			// 100: a fence's lines are code, whatever they look like.
			priority: 100,
			starts: (lines, at) => FENCE.test(lines[at]),
			parse(lines, at, md) {
				const fence = FENCE.exec(lines[at])!;
				const mark = fence[1];
				const code: string[] = [];
				let i = at + 1;
				for (; i < lines.length; i++) {
					const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(lines[i]);
					if (close && close[1][0] === mark[0] && close[1].length >= mark.length) break;
					code.push(lines[i]);
				}
				const body = code.join('\n');
				const type = md.schema.nodes.code_block;
				const language = fence[2].trim().split(/\s+/)[0];
				const attrs = type.spec.attrs && 'language' in type.spec.attrs ? { language } : null;
				return { node: type.create(attrs, body ? md.schema.text(body) : null), lines: i + 1 - at };
			},
		},
	],
	write: {
		code_block(node) {
			const text = node.textContent;
			const longest = Math.max(2, ...(text.match(/^`{3,}/gm) ?? []).map((r) => r.length));
			const fence = '`'.repeat(longest + 1);
			// A language with a space or a backtick in it can't go after a fence; it's left off.
			const language = String(node.attrs.language ?? '');
			const info = /^[^\s`]+$/.test(language) ? language : '';
			return `${fence}${info}\n${text}${text ? '\n' : ''}${fence}`;
		},
	},
};
