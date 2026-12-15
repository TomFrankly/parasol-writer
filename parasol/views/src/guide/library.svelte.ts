/**
 * The database app in packages/views/README.md: several collections, each a page in the sidebar,
 * with links between them shown both ways, one collection loaded only when its page opens, and
 * edits sent to a server. LibraryApp.svelte draws it. The README's snippets are regions of this file.
 */
import { MemorySource, ViewAddress, persistedViews, syncWrites, type MemoryRow, type PersistedViews } from '@parasolui/views'
import { groupBy, makeView, setRefResolver, refKind, type Field, type ViewConfig } from '@parasolui/views/core'
import { SyncTracker } from '@parasolui/ui/sync'
import type { IconName } from '@parasolui/ui/icon'
import data from './library.json'

// #region relations
// A link is `<kind>:<row id>`. A book's Authors holds `author:1`; an author's Books is worked out from those.
const AUTHOR_FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'born', name: 'Born', type: 'number', numberFormat: 'plain' },
	{ id: 'books', name: 'Books', type: 'ref', refKinds: ['book'], many: true, readOnly: true },
]

/** Each author's books, from the books' Authors: the links are kept on one side and shown on both. */
export function withBooks(authors: MemoryRow[], books: MemoryRow[]): MemoryRow[] {
	const by = new Map<string, string[]>()
	for (const a of authors) by.set(`author:${a.id}`, [])
	for (const b of books) for (const a of (b.values.authors as string[] | null) ?? []) by.get(a)?.push(`book:${b.id}`)
	return authors.map((a) => ({ id: a.id, values: { ...a.values, books: by.get(`author:${a.id}`) ?? [] } }))
}
// #endregion

// #region cover
const BOOK_FIELDS: Field[] = [
	{ id: 'title', name: 'Title', type: 'text', primary: true },
	// `pageCover`: the picture across the top of the book's page; cards show it too.
	{ id: 'cover', name: 'Cover', type: 'image', pageCover: true, readOnly: true },
	{ id: 'authors', name: 'Authors', type: 'ref', refKinds: ['author'], many: true },
	{
		id: 'genre',
		name: 'Genre',
		type: 'choice',
		options: [
			{ id: 'novel', label: 'Novel', hue: 'blue' },
			{ id: 'gothic', label: 'Gothic', hue: 'violet' },
			{ id: 'adventure', label: 'Adventure', hue: 'teal' },
		],
	},
	{ id: 'published', name: 'Published', type: 'date' },
	{ id: 'read', name: 'Read', type: 'checkbox' },
]

const coversView = (fields: Field[]) =>
	makeView(fields, { name: 'Covers', kind: 'gallery', gallery: { size: 'm', cover: 'cover', fit: 'contain', showNames: false } })
// #endregion

const LOAN_FIELDS: Field[] = [
	{ id: 'name', name: 'Loan', type: 'text', primary: true, readOnly: true },
	{ id: 'book', name: 'Book', type: 'ref', refKinds: ['book'], readOnly: true },
	{ id: 'out', name: 'Borrowed', type: 'date', readOnly: true },
	{ id: 'back', name: 'Returned', type: 'date', readOnly: true },
]

// #region write
/** Whether the book edits have reached the server: marks the values still saving, and a toast with Retry if one fails. */
export const sync = new SyncTracker()

/** The books: every edit shows at once and is sent as one PATCH of the values it changed. */
const { source: books } = syncWrites(new MemorySource(BOOK_FIELDS, data.books), {
	sync,
	save: async (edits) => {
		const res = await fetch('/api/books', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(edits) })
		if (!res.ok) throw new Error(`The server said ${res.status}`)
	},
})
// #endregion

const authors = new MemorySource(AUTHOR_FIELDS, withBooks(data.authors, data.books))
// The other side follows: a book's Authors edited (or undone) redraws the authors it named.
books.subscribe(({ changes }) => {
	if (changes?.some((c) => c.kind !== 'update' || c.fields.includes('authors'))) authors.put(withBooks(authors.data, books.data))
})

// #region late
/** The loans: too many to fetch with the rest, so fetched when their page first opens, in parts. */
export class LateSource {
	readonly source: MemorySource
	ready = $state(false)
	failed = $state<string | null>(null)
	#parts: string[]
	#started = false
	constructor(fields: Field[], parts: string[]) {
		// Empty until its rows are in: ViewHost draws the layout's skeleton meanwhile (`loading`).
		this.source = new MemorySource(fields, [])
		this.#parts = parts
	}
	/** Fetches every part, then hands the source all the rows at once. */
	async load() {
		if (this.#started) return
		this.#started = true
		this.failed = null
		try {
			const parts = await Promise.all(
				this.#parts.map(async (url) => {
					const res = await fetch(url)
					if (!res.ok) throw new Error(`${url}: ${res.status}`)
					return (await res.json()) as MemoryRow[]
				}),
			)
			this.source.load(parts.flat())
			this.ready = true
		} catch (e) {
			this.failed = `Couldn't load the loans (${(e as Error).message}).`
			this.#started = false
		}
	}
}

export const loans = new LateSource(LOAN_FIELDS, ['data/loans/part-000.json', 'data/loans/part-001.json'])
// #endregion

// #region pages
/** What the sidebar shows for a page, and the kind of its rows' links (`book` in `book:2`) with its name for one. */
type PageInfo = { slug: string; label: string; icon: IconName; kind: string; noun: string }
/** One page in the sidebar: a collection, its saved views and its place in the address (`#/books/all-books/2`). */
export type Page = PageInfo & { source: MemorySource; views: PersistedViews; address: ViewAddress }

function page(info: PageInfo, source: MemorySource, starters: (fields: Field[]) => ViewConfig[]): Page {
	const views = persistedViews(`library:views:${info.slug}`, () => source.fields, () => starters(source.fields))
	return { ...info, source, views, address: new ViewAddress(`#/${info.slug}`, views) }
}

function byGenre(fields: Field[]) {
	const v = makeView(fields, { name: 'By genre', kind: 'board' })
	groupBy(v, fields.find((f) => f.id === 'genre') ?? null)
	return v
}

export const PAGES: Page[] = [
	page({ slug: 'books', label: 'Books', icon: 'lucide:book-open', kind: 'book', noun: 'Book' }, books, (f) => [makeView(f, { name: 'All books' }), coversView(f), byGenre(f)]),
	page({ slug: 'authors', label: 'Authors', icon: 'lucide:users', kind: 'author', noun: 'Author' }, authors, (f) => [makeView(f, { name: 'All authors' })]),
	page({ slug: 'loans', label: 'Loans', icon: 'lucide:clock', kind: 'loan', noun: 'Loan' }, loans.source, (f) => [makeView(f, { name: 'All loans', sorts: [{ field: 'out', dir: 'desc' }] })]),
]
// #endregion

// #region resolver
const byKind = new Map(PAGES.map((p) => [p.kind, p]))
const rowOf = (id: string) => id.slice(id.indexOf(':') + 1)
const nameOf = (p: Page, row: string) => p.source.cell(row, p.source.fields.find((f) => f.primary)!.id).value

/** The address of a row's page: its collection's page, current view, with the row open. */
export function hrefOf(id: string): string | null {
	const p = byKind.get(refKind(id))
	return p ? p.address.hrefOf(p.views.current, rowOf(id)) : null
}

// Names each link in every view, opens its row's page on a click, and lets a link be typed or picked.
setRefResolver({
	resolve(id) {
		const p = byKind.get(refKind(id))
		// A row that isn't there names nothing: the link shows as gone.
		const name = p ? nameOf(p, rowOf(id)) : null
		return name == null ? null : { name: String(name), kind: p!.kind }
	},
	open(id) {
		const href = hrefOf(id)
		if (href) location.hash = href
	},
	search(query, kinds) {
		const q = query.trim().toLowerCase()
		return PAGES.filter((p) => !kinds?.length || kinds.includes(p.kind)).flatMap((p) =>
			p.source.rows.map((row) => ({ id: `${p.kind}:${row}`, name: String(nameOf(p, row) ?? ''), kind: p.kind })).filter((hit) => hit.name.toLowerCase().includes(q)),
		)
	},
	kindInfo: (kind) => {
		const p = byKind.get(kind)
		return p ? { label: p.noun, icon: p.icon } : null
	},
})
// #endregion
