/**
 * Headings 1–3: `#`, `##`, `###` as you type, ⌘⌥1–3, the `/` menu; Enter after one goes on in a
 * paragraph.
 */
import { setBlockKeeping } from '../../model/blocks';
import type { Extension } from '../../core/extension';
import { headingMarkdown } from './markdown';
import { toBlock } from '../list';
import { blockConvertInputRule, exitHeadingOnEnter, unsetEmptyHeading } from './commands';
import { keptAttributes } from '../../markdown/attributes';

/** A heading read from HTML: its level, and the attribute block the editor's own copy carries. */
const read = (level: number) => (dom: HTMLElement | string) => ({ level, attributes: typeof dom === 'string' ? null : keptAttributes(dom.getAttribute('data-attributes')) });

export { blockConvertInputRule, exitHeadingOnEnter } from './commands';

// 10, the text-block band: after lists (50); mutually exclusive with quotes' and code's Enter.
const TEXT = 10;

export const heading: Extension = {
	name: 'heading',
	markdown: headingMarkdown,
	requires: ['paragraph'],
	nodes: {
		heading: {
			/** `attributes`: its Markdown attribute block as written, ` {#id}` (markdown/attributes.ts), or null. */
			attrs: { level: { default: 1 }, attributes: { default: null } },
			content: 'inline*',
			group: 'block',
			defining: true,
			// Takes no children (model/depth.ts `isChildless`), as Notion's: Tab or a drag under it
			// leaves a block at its depth. A toggle heading is a toggle, and takes them.
			childless: true,
			parseDOM: [
				{ tag: 'h1', getAttrs: read(1) },
				{ tag: 'h2', getAttrs: read(2) },
				{ tag: 'h3', getAttrs: read(3) },
				{ tag: 'h4', getAttrs: read(3) },
				{ tag: 'h5', getAttrs: read(3) },
				{ tag: 'h6', getAttrs: read(3) },
			],
			// The weight is the kit's (a Tailwind class), so the stylesheet needs no number of its own.
			toDOM: (node) => ['h' + node.attrs.level, { class: 'font-semibold', ...(keptAttributes(node.attrs.attributes) && { 'data-attributes': String(node.attrs.attributes) }) }, 0],
		},
	},
	commands: ({ schema }) => ({
		'heading.1': { run: setBlockKeeping(schema.nodes.heading, { level: 1 }), label: 'Heading 1', keys: ['Mod-Alt-1'] },
		'heading.2': { run: setBlockKeeping(schema.nodes.heading, { level: 2 }), label: 'Heading 2', keys: ['Mod-Alt-2'] },
		'heading.3': { run: setBlockKeeping(schema.nodes.heading, { level: 3 }), label: 'Heading 3', keys: ['Mod-Alt-3'] },
	}),
	keys: () => ({
		'Mod-Alt-1': { run: 'heading.1' },
		'Mod-Alt-2': { run: 'heading.2' },
		'Mod-Alt-3': { run: 'heading.3' },
		Enter: { run: exitHeadingOnEnter, priority: TEXT },
		Backspace: { run: unsetEmptyHeading, priority: TEXT },
	}),
	// #, ##, ### → headings, keeping what is already on the line
	inputRules: () => [blockConvertInputRule(/^#\s$/, 'heading', { level: 1 }), blockConvertInputRule(/^##\s$/, 'heading', { level: 2 }), blockConvertInputRule(/^###\s$/, 'heading', { level: 3 })],
	slashItems: ({ schema }) => [
		{ id: 'h1', group: 'Basic', icon: 'lucide:heading-1', label: 'Heading 1', hint: '#', words: 'title big', aliases: ['#', '1'], run: toBlock(setBlockKeeping(schema.nodes.heading, { level: 1 })) },
		{ id: 'h2', group: 'Basic', icon: 'lucide:heading-2', label: 'Heading 2', hint: '##', words: 'subtitle', aliases: ['##', '2'], run: toBlock(setBlockKeeping(schema.nodes.heading, { level: 2 })) },
		{ id: 'h3', group: 'Basic', icon: 'lucide:heading-3', label: 'Heading 3', hint: '###', words: 'small', aliases: ['###', '3'], run: toBlock(setBlockKeeping(schema.nodes.heading, { level: 3 })) },
	],
};
