/** ProseMirror schema for the formula input: paragraphs of text and chips. */

import { Schema } from 'prosemirror-model'

export const formulaSchema = new Schema({
	nodes: {
		doc: { content: 'paragraph+' },
		paragraph: {
			content: '(text | formulaRef)*',
			toDOM: () => ['p', 0],
			parseDOM: [{ tag: 'p' }],
		},
		text: { group: 'inline' },
		formulaRef: {
			inline: true,
			atom: true,
			// Side arrows step past a chip. Shift-arrows and a drag still
			// include it in a text selection.
			selectable: false,
			group: 'inline',
			attrs: {
				key: { default: '' },
				id: { default: '' },
				name: { default: 'Missing' },
				group: { default: '' },
				source: { default: '' },
				plugin: { default: '' },
				basicDataEquivalentGroup: { default: '' },
				icon: { default: '' },
				color: { default: '' },
				missing: { default: false },
				/** Reachability of the page the chip points at: '' (not checked), 'checking' or 'unreachable'. Never saved. */
				status: { default: '' },
				statusMessage: { default: '' },
			},
			toDOM(node) {
				const missing = node.attrs.missing ? ' is-missing' : ''
				return [
					'span',
					{
						class: `data-inline-mention${missing}`,
						'data-ref': String(node.attrs.key || ''),
					},
					String(node.attrs.name || 'Missing'),
				]
			},
			parseDOM: [
				{
					tag: 'span[data-ref]',
					getAttrs(dom) {
						const el = dom as HTMLElement
						return {
							key: el.getAttribute('data-ref') || '',
							name: el.textContent || 'Missing',
							missing: el.classList.contains('is-missing'),
						}
					},
				},
			],
		},
	},
})
