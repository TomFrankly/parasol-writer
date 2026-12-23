/**
 * A new Block Tree's first pages: Welcome, which says how the workspace works, with one page
 * inside it (as a page block in its text), and Block Examples (starter/index.ts writes both).
 * Plain editor JSON; the editor gives every block its id the first time the page is opened.
 */
import type { StoredPage } from './page-store'

type Json = { type: string; attrs?: Record<string, unknown>; content?: Json[]; text?: string }

const p = (text: string): Json => ({ type: 'paragraph', content: [{ type: 'text', text }] })

export async function firstPages(newId: () => string, save: (file: File) => Promise<string>): Promise<{ pages: StoredPage[]; docs: Map<string, Json> }> {
	const [welcome, inside, examples] = [newId(), newId(), newId()]
	const { starterDocs } = await import('../starter')
	const starter = await starterDocs('blocks', `page:${examples}`, save)
	const page = (id: string, title: string, emoji: string, order: string, parent: string | null = null): StoredPage => ({ id, parent, order, kind: 'page', title, icon: { type: 'emoji', emoji }, body: id })
	const pages = [page(welcome, 'Welcome', '👋', 'a0'), page(inside, 'A page inside a page', '📄', 'a0', welcome)]
	const docs = new Map<string, Json>([
		[
			welcome,
			{
				type: 'doc',
				content: [...(starter.welcome.content ?? []), { type: 'page', attrs: { page: inside, title: 'A page inside a page' } }, p('Delete these pages whenever you like.')],
			},
		],
		[inside, { type: 'doc', content: [p('Pages can hold pages, as deep as you like. The path at the top takes you back up.'), p('Each page can have its own icon and cover. Point at the title to add them.')] }],
	])
	if (starter.examples) {
		pages.push(page(examples, 'Block Examples', '🧱', 'a1'))
		docs.set(examples, starter.examples)
	}
	return { pages, docs }
}
