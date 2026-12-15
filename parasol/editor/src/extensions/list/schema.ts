/**
 * The list row node. kind is bullet, ordered, or todo. depth is how far it is nested under the
 * previous list item. Children are the following items with a greater depth, not nodes inside this one.
 */
import type { NodeSpec } from 'prosemirror-model';

/** How far each depth indents a row, in rem (a drag's depth by x steps by it too). */
export const LIST_INDENT_REM = 1.5;

export const flatListItem: NodeSpec = {
	content: 'inline*',
	group: 'block',
	defining: true,
	// Its own toDOM draws its depth (the nest extension draws every other block's).
	drawsDepth: true,
	attrs: {
		kind: { default: 'bullet' },
		depth: { default: 0 },
		checked: { default: false },
	},
	parseDOM: [
		{
			tag: 'div[data-flat-list-item]',
			getAttrs(dom) {
				const el = dom as HTMLElement;
				return {
					kind: el.getAttribute('data-kind') || 'bullet',
					depth: Number(el.getAttribute('data-depth') || '0'),
					checked: el.getAttribute('data-checked') === 'true',
				};
			},
		},
		// A list copied from a web page: each <li> is a row, as deep as the lists around it.
		{
			tag: 'li',
			getAttrs(dom) {
				const el = dom as HTMLElement;
				let depth = -1;
				for (let up = el.parentElement; up; up = up.parentElement) if (up.matches('ul, ol')) depth++;
				const box = el.querySelector(':scope > input[type="checkbox"], :scope > p > input[type="checkbox"]') as HTMLInputElement | null;
				return {
					kind: box || el.hasAttribute('data-checked') ? 'todo' : el.parentElement?.matches('ol') ? 'ordered' : 'bullet',
					depth: Math.max(0, depth),
					checked: box ? box.hasAttribute('checked') || box.checked : el.getAttribute('data-checked') === 'true',
				};
			},
		},
	],
	toDOM(node) {
		const depth = Number(node.attrs.depth ?? 0);
		return [
			'div',
			{
				'data-flat-list-item': 'true',
				'data-kind': String(node.attrs.kind ?? 'bullet'),
				'data-depth': String(depth),
				'data-checked': node.attrs.checked ? 'true' : 'false',
				class: 'flat-list-item',
				...(depth > 0 ? { style: `margin-left: ${depth * LIST_INDENT_REM}rem` } : {}),
			},
			0,
		];
	},
};
