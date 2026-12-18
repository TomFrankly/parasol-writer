/**
 * A new Block Tree's first pages: Welcome, which says how the workspace works, with one page
 * inside it (as a page block in its text). Plain editor JSON (@parasolui/editor's schema); the
 * editor gives every block its id the first time the page is opened.
 */
import type { StoredPage } from './page-store'

type Json = {
	type: string
	attrs?: Record<string, unknown>
	content?: Json[]
	text?: string
	marks?: { type: string }[]
}

const text = (t: string, bold = false): Json => ({
	type: 'text',
	text: t,
	...(bold && { marks: [{ type: 'strong' }] }),
})
const p = (...parts: (string | Json)[]): Json => ({
	type: 'paragraph',
	content: parts.map((x) => (typeof x === 'string' ? text(x) : x)),
})
const bullet = (...parts: (string | Json)[]): Json => ({
	type: 'flat_list_item',
	attrs: { kind: 'bullet', depth: 0, checked: false },
	content: parts.map((x) => (typeof x === 'string' ? text(x) : x)),
})
const todo = (t: string, checked = false): Json => ({
	type: 'flat_list_item',
	attrs: { kind: 'todo', depth: 0, checked },
	content: [text(t)],
})
const h = (level: number, t: string): Json => ({
	type: 'heading',
	attrs: { level },
	content: [text(t)],
})
const page = (id: string, title: string): Json => ({
	type: 'page',
	attrs: { page: id, title },
})

export function firstPages(newId: () => string): {
	pages: StoredPage[]
	docs: Map<string, Json>
} {
	const welcome = newId()
	const inside = newId()
	const pages: StoredPage[] = [
		{
			id: welcome,
			parent: null,
			order: 'a0',
			kind: 'page',
			title: 'Welcome',
			icon: { type: 'emoji', emoji: '👋' },
			body: welcome,
		},
		{
			id: inside,
			parent: welcome,
			order: 'a0',
			kind: 'page',
			title: 'A page inside a page',
			body: inside,
		},
	]
	const docs = new Map<string, Json>([
		[
			welcome,
			{
				type: 'doc',
				content: [
					p('This workspace is a ', text('block tree', true), ': pages inside pages, each made of blocks, as in Notion. It’s kept in a database in this browser. No account needed.'),
					h(2, 'Try it'),
					todo('Type / for blocks: headings, lists, toggles, callouts, columns and more'),
					todo('Type /page to make a page inside this one'),
					todo('Drag a block by its handle to move it'),
					todo('Add a page from the sidebar, or a page inside another with its +'),
					h(2, 'Pages inside this one'),
					page(inside, 'A page inside a page'),
				],
			},
		],
		[
			inside,
			{
				type: 'doc',
				content: [p('Pages can hold pages, as deep as you like. The path at the top goes back up.'), bullet('Each page has its own icon and cover: point at the title to add them.')],
			},
		],
	])
	return { pages, docs }
}
