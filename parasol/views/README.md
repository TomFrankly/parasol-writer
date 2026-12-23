# @parasolui/views

Data views for Svelte 5: a table, list, gallery, board and calendar over one data source, with
filters, sorts, groups, search, a selection model, undo, saved views and a page for each row.

An app places one component, `ViewHost`, and hands it a source (the rows) and a view (how to show
them). Everything else in the toolbar, the layouts and the row's page comes with it. Build a
database app on ViewHost, not on `DataTable` from `@parasolui/ui/desktop`: DataTable is a plain
table for a short list of values, while ViewHost draws only the rows near the screen in every
layout and is what the kit's database example, `apps/bench`, uses for its collection of about
500,000 earthquakes.

The headless parts (fields, views, filters, sorting, queries) are in `@parasolui/views/core`,
plain TypeScript with no Svelte. Every name each entry exports is listed in
[ENTRIES.md](ENTRIES.md).

Each Svelte and TypeScript block below is a part of a file in `src/guide/`, which type-checks with
the repo and runs in `src/guide/guide.svelte.test.ts`. A test fails when a block no longer matches
its file.

## Setup

An app on the kit is set up as the [root README](../../README.md#an-app-on-the-kit) says. The
views add one stylesheet, after the kit's:

```css
@import '@parasolui/ui/styles/parasol.css';
@import '@parasolui/views/styles/views.css';
```

The icons the views draw are in the kit's base set (`@parasolui/ui/icons/base.json`), so an app
that registers that set has them. An app that registers only the icons it names adds
`VIEW_ICONS` from `@parasolui/views/icons`.

## Quick start

Rows from JSON, a `MemorySource` with typed properties, saved views made with `makeView`, and one
`<ViewHost>`:

<!-- snippet: src/guide/QuickStart.svelte -->
```svelte
<script lang="ts">
	import { MemorySource, ViewHost, persistedViews } from '@parasolui/views'
	import { groupBy, makeView, type Field } from '@parasolui/views/core'
	import books from './books.json'

	// Each property: the key it has in a row's values, its name and its type.
	const fields: Field[] = [
		{ id: 'title', name: 'Title', type: 'text', primary: true },
		{ id: 'author', name: 'Author', type: 'text' },
		{ id: 'cover', name: 'Cover', type: 'image' },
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
		{ id: 'pages', name: 'Pages', type: 'number' },
		{ id: 'read', name: 'Read', type: 'checkbox' },
	]

	// A row is its id and its values by property id.
	const source = new MemorySource(
		fields,
		books.map(({ id, ...values }) => ({ id, values })),
	)

	// The saved views: the toolbar's tabs, kept in localStorage with every change made in them.
	const views = persistedViews('my-app:books:views', () => source.fields, () => {
		const board = makeView(source.fields, { name: 'By genre', kind: 'board' })
		groupBy(board, source.fields.find((f) => f.id === 'genre') ?? null)
		return [
			makeView(source.fields, { name: 'All books' }),
			makeView(source.fields, { name: 'Covers', kind: 'gallery' }),
			board,
			makeView(source.fields, { name: 'Published', kind: 'calendar', calendar: { field: 'published' } }),
		]
	})
</script>

<ViewHost {source} view={views.view} {views} />
```

`books.json` is an array of objects (`{ "id": "1", "title": "Emma", "genre": "novel", … }`); a
picture is `{ "src": "…" }`, a date `"1815-12-23"`, a choice the id of one of its options.

That one ViewHost gives:

- the saved views as tabs, with + to add one and a menu on each to rename, duplicate or delete it
- Table, Gallery, Board, List and Calendar layouts, picked in the view's Settings (Layout)
- Filter, Sort and Group, search (`/`), and showing or hiding properties (Settings, Properties)
- column widths dragged in a table, and values edited in place, with undo (⌘Z)
- a page for each row (⌘↵ or a double-click): its properties, its page text, and ‹ › to step
- every change to a view (its filters, sorts, columns, layout) kept in localStorage by
  `persistedViews`
- the keys: ↑ ↓ to move, ⌘↵ to open, Delete with Undo, ⌘/ for the row's menu, Esc to close a page

An app whose views are fixed passes `views={{ all, select }}` instead (`SavedViews`). One that keeps
its own list of views and lets people delete them gives `restore(view, at)` beside `remove`, so the
toast after a delete can put the view back; `persistedViews` needs nothing. A list of the views
outside the toolbar (a sidebar) deletes with `deleteView(views, view, toaster)`, which shows that
toast too.
`persistedViews` takes a fourth argument: `{ drafts: true }` keeps changes to what a view shows
unsaved until Save, and `{ store: { load, save } }` keeps the views on the app's server as well as
in the browser. When the app hears that they changed there (a sync brought in another device's
change), `views.refresh()` asks for them again and joins them with what isn't saved here yet.

`starters` makes the views for a browser's first visit, and they're saved in localStorage then,
before anyone changes them. Make them the same on every screen: starters picked by screen size (a
List on a phone, a Table on a desktop) are kept as the first screen made them, so a phone's first
visit leaves that browser's desktop window on the List too. For a phone, add a List view to the
starters and let people pick it, or keep a phone's views under a key of their own.

## A source's rows

- `source.rows` is the row ids, in order (strings), and `source.data` is the rows themselves
  (`{ id, values }`). Read `data`; don't change it in place.
- `source.cell(row, field).value` is one value of one row, a formula's result included.
- `source.write([{ row, field, value }], 'Rename')` changes values, as one undo step, as an edit
  in the view does. Use it to change one property and leave the rest.
- `source.put(rows)` takes rows from outside, not as an undo step: a new id is added, and a row
  whose id is there takes the values given **in place of its own**, so a key left out is removed.
  Give it a row's whole values, or use `write` for one property.
- `source.load(rows)` replaces every row, and clears undo: an earlier step would put the old rows
  back. Setting `source.data` does the same.
- `source.can` says what people can do. `edit` is for values, and rows can be deleted when it's on;
  `removeRows` sets deleting by itself, either way. Without `editFields` the properties stay as they
  are, and no new options are made from a name someone types, pastes or imports.
- A deleted row is in the trash (`source.trashed()`, `restoreRows`, `purgeRows`). So is a new row
  that had a page or values typed in it when undo went back past adding it.

### What a value becomes when it's copied, imported or read as another type

- Copying puts the stored values on the clipboard beside the text, so a paste in a view keeps a
  number's digits, a date's time zone, a choice's option and text's bold and links. Other apps get
  the text.
- Export as CSV writes numbers with all their digits, dates as `2026-11-12` or with their time and
  zone, and an option whose name has a comma in quotes. Bold and links in text are left out. Text a
  spreadsheet would read as a formula (it starts with `=`, `+`, `-` or `@`) gets an apostrophe before
  it, as do such names, unless Safe for spreadsheets is off (`exportCSV(…, { safe: false })`). An import
  takes the apostrophe off, so text that began with one itself is exact too. Copying adds none.
- A paste, an import and a change of type say how many values didn't fit. A paste leaves the old
  value where one didn't fit.
- A link is copied as the thing it points at. As text it's the thing's name, which links again only
  when one thing has that name.
- `parseDate` reads dates as people write them ("Nov 12, 2026", "12 November", "11/12/2026", "Mar 3"
  as this year's), and nothing else: "Item 5" and "12" aren't dates. Numbers are read as they're
  written in other countries too: "1.234,56", "1,5".

## Several collections, one page each

Each collection gets its own source, saved views and address (`ViewAddress`), so a view and an
open row are in the URL (`#/books/all-books/2`), and Back, Forward, links and reloads follow it:

<!-- snippet: src/guide/library.svelte.ts#pages -->
```ts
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
```

The sidebar lists the pages, and the page the address names is the one shown. Going to a page
puts the keys in its view (`host.focus()`):

<!-- snippet: src/guide/LibraryApp.svelte#sidebar -->
```ts
// The page shown is the address's first word: `#/authors/all-authors/2` is Authors.
const slugOf = () => location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]
let slug = $state(slugOf())
const page = $derived(PAGES.find((p) => p.slug === slug) ?? PAGES[0])
$effect(() => {
	const follow = () => (slug = slugOf())
	addEventListener('hashchange', follow)
	return () => removeEventListener('hashchange', follow)
})

let host = $state<ReturnType<typeof ViewHost>>()
/** Shows a page at the view it was left on, with the keys in its view. */
async function go(to: Page, after?: () => void) {
	after?.()
	location.hash = to.address.hrefOf(to.views.current)
	slug = to.slug
	await tick()
	host?.focus()
}
```

<!-- snippet: src/guide/LibraryApp.svelte#nav -->
```svelte
{#snippet nav(after?: () => void)}
	<SidebarSection label="Library">
		{#each PAGES as p (p.slug)}
			{@const waiting = p.source === loans.source && !loans.ready}
			<SidebarItem icon={p.icon} label={p.label} count={waiting ? undefined : p.source.rows.length.toLocaleString()} active={p === page} onclick={() => go(p, after)} />
		{/each}
	</SidebarSection>
{/snippet}

<DesktopShell fill="window">
	{#snippet sidebar()}
		{#if phone}
			<SidebarDrawer bind:open={drawerOpen} title="Library">{@render nav(() => (drawerOpen = false))}</SidebarDrawer>
		{:else}
			<Sidebar title="Library">{@render nav()}</Sidebar>
		{/if}
	{/snippet}
	<main class="flex min-h-0 min-w-0 flex-1 flex-col">
		{#key page.slug}
			<ViewHost
				bind:this={host}
				source={page.source}
				view={page.views.view}
				views={page.views}
				address={page.address.address}
				loading={page.source === loans.source && !loans.ready}
				error={page.source === loans.source ? loans.failed : null}
				onretry={() => loans.load()}
				onmenu={phone ? () => (drawerOpen = true) : undefined}
			>
				{#snippet end()}<SyncStatus {sync} />{/snippet}
			</ViewHost>
		{/key}
	</main>
</DesktopShell>
```

`{#key page.slug}` gives each page its own ViewHost. The whole app is `src/guide/LibraryApp.svelte`
and `src/guide/library.svelte.ts`.

## Links between collections, shown both ways

A link is a `ref` property whose values are ids of the form `<kind>:<row id>` (`author:1`).
`refKinds` says what it links to and `many` lets it hold several. Store a link on one side and
work out the other side as the rows load:

<!-- snippet: src/guide/library.svelte.ts#relations -->
```ts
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
```

When a book's Authors changes, the author's Books follows (in `src/guide/library.svelte.ts`:
`books.subscribe`, then `authors.put`).

The views don't know what an id means. The app's resolver names each link, opens its row's page
when it's clicked, and finds rows by name when a link is typed or picked. The picker shows every
row `search` finds. Text that's typed, pasted or imported links only when it says which row: its id,
or its whole name, when one row has that name (written just so, else in any case). Anything else
doesn't fit: the old value stays and the view says so, and an import leaves the value blank and
lists it. So `search` puts every row of exactly that name first, before any limit. `setRefResolver` and
`refKind` are in the headless entry, not the root one:
`import { refKind, setRefResolver } from '@parasolui/views/core'`.

<!-- snippet: src/guide/library.svelte.ts#resolver -->
```ts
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
```

## Pictures on cards and pages

An `image` property holds a picture (`{ src, thumb?, color?, width?, height? }`). `pageCover: true`
makes it the picture across the top of the row's page. A gallery's or board's cards show the
picture the view's `gallery.cover` names (`makeView` picks the first picture property):

<!-- snippet: src/guide/library.svelte.ts#cover -->
```ts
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
```

`thumb` is a small copy for cards and cells, and `color` shows until the picture has loaded. To
draw something else in a card's cover (a video player, a file's icon), give ViewHost a
`cardCover` snippet.

## A row's page, and previous and next

The row's page opens beside the view (Side peek), over it (Center peek) or in its place (Full
page): each view's Settings (Layout, Open pages in) choose it. The page has ‹ › buttons that step
through the view's rows. The views bind no keys for that, since ← → belong to the table's cells,
so the app adds its own as actions:

<!-- snippet: src/guide/LibraryApp.svelte#steps -->
```ts
// Previous and next row while a row's page is open; the page's own ‹ › buttons step too.
const actions = new ActionRegistry().register(
	{ id: 'row.next', label: 'Next row', group: 'Row', keys: ['J'], enabled: () => !!host?.canStep(1), run: () => host?.step(1) },
	{ id: 'row.previous', label: 'Previous row', group: 'Row', keys: ['K'], enabled: () => !!host?.canStep(-1), run: () => host?.step(-1) },
)
```

The page's text is the row's body, not a property: `source.body(id)` and `source.setBody(id, doc)`.
When the app is only loading a page into a `MemorySource`, `setBody(id, doc, { outside: true })`
leaves the row's Last edited time as it was. Use it to fill a source with pages: an import, a
restore, the rows an app starts with. `put(rows)` keeps the Last edited time a row comes with.
A source that reads a page's text only when its row opens also needs `loadBody(id)`: a promise that
settles once `body(id)` has the text, and rejects when it can't be read. Duplicate waits for it, and
makes no copy when it rejects. Without it, the copy of a row that was never opened has no text.
An entry from an API whose text people read but don't change keeps this page with its text locked
([Reference rows](#reference-rows-fixed-text-on-each-rows-page)). A row whose page should be the
app's own from top to bottom (an email) is drawn with ViewHost's `page` snippet.

## A big collection, loaded when it's needed

Keep a collection out of the first load when it's big, and fetch it when its page first opens. Its
source starts empty, and ViewHost's `loading` draws each layout's own skeleton until the rows are
in; `error` and `onretry` draw the failed state with Retry:

<!-- snippet: src/guide/library.svelte.ts#late -->
```ts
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
```

<!-- snippet: src/guide/LibraryApp.svelte#late-page -->
```ts
// The loans are fetched the first time their page shows.
$effect(() => {
	if (page.source === loans.source) void loans.load()
})
```

The ViewHost for it, in the nav block above, passes `loading={… && !loans.ready}`,
`error={… loans.failed …}` and `onretry`.

How far this goes: `apps/bench` keeps about 500,000 earthquakes in one `MemorySource` in the
browser, fetched in parts when the Earthquakes section opens, and shows them in every layout.
A MemorySource keeps its rows as plain objects (not deep Svelte state) unless it's made with
`{ raw: false }`, which is what lets it hold that many. `source.put(rows)` adds rows to a source
that already has some, to show each part as it arrives (a row whose id is already there takes the
new values whole, as [A source's rows](#a-sources-rows) says). Rows that live on a server and are too
many to fetch at all are a `PagedSource` or `QuerySource`; see
[Fast apps at any size](../../docs/fast-apps.md).

`openLater` and `lazy` are for an app's own code that loads on first use (a Settings dialog), not
for data.

## Writing rows back

Edits in the views go to the source and show at once. To send them to a server, wrap the source in
`syncWrites`: each change runs `save` with the values it changed, and while a save runs its values
are marked; if it fails, the `SyncTracker` offers Retry and Revert:

<!-- snippet: src/guide/library.svelte.ts#write -->
```ts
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
```

`<SyncStatus {sync} />` (in ViewHost's `end` snippet in the nav block above) says Saving, Saved or
Couldn't save. `syncWrites` sends values only; added and removed rows, properties and pages are the
app's to save, from `source.subscribe(({ changes }) => …)`. Edits kept in the browser only (no
server) are `persistSource(source, { key })`. When what's saved changes shape, raise its `version` and pass
`migrate`; without one, older data is left alone and nothing is saved. `<SaveNotice of={saved} />`
(`@parasolui/ui/save-notice`) says so, and when a save fails. For rows in a database of your own,
`persistSource(source, { key, only: 'settings', store })` keeps just what people change in the
properties (a page cover's height, options' colors, number formats, names), and `saveQueue` from
`@parasolui/ui/unsaved` saves the rows. Both keep what a closing tab couldn't save, as does a
`QuerySource` given `keepUnsaved`.

## Rows the app doesn't own: a read-only view

Rows from an API, a feed or another app's export are shown, not changed. Give their ViewHost
`readOnly` (`<ViewHost {source} view={views.view} {views} readOnly />`).

`readOnly` turns off every way the view writes: editing values, titles and page text, New and Add
row, Duplicate, Import, Delete (the row menu, ⌫, the bulk bar), moving rows, adding or changing
properties, Trash and undo. A row's page shows its text without the editor's "Write, or type / for
blocks" line, and nothing for a row with none. Sorting, filtering, grouping, search, the layout and
its settings, and opening a row still work, and the app's own row menu items (`menu`) still show. A
table drops its row numbers and checkboxes too, unless `rowNumbers` or `checkboxes` turn them back
on. The source itself stays writable, so the app can still `load` or `put` fresh rows into it.

Marking every property `readOnly` is not the same: Delete is still in the row menu, and it works.
Setting `source.can.edit = false` takes Delete away too, unless `can.removeRows` is `true`. A property's own `readOnly` is for one value people can't
change in an otherwise editable collection (a computed count, a link kept from the other side, a
picture from the server).

## Reference rows: fixed text on each row's page

Some rows are entries from somewhere else: a field guide's creatures, a catalog's products, a
dictionary's words, fetched from an API. Each row's page shows its properties and then the entry's
own text (a description, a definition) that people read but don't change. That text is the row's
page, `source.body(id)`, not a property: a property holding a paragraph is drawn as one long cell
in the table, and the page's editor would stay empty, saying "Write, or type / for blocks".

Give the source a `body(id)` that returns the text as a page. The editor's document is JSON, a
`doc` holding blocks; plain text becomes a paragraph per part:

<!-- snippet: src/guide/creatures.ts#source -->
```ts
const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true, readOnly: true },
	{
		id: 'habitat',
		name: 'Habitat',
		type: 'choice',
		readOnly: true,
		options: [
			{ id: 'hills', label: 'Hills', hue: 'orange' },
			{ id: 'forest', label: 'Forest', hue: 'green' },
			{ id: 'coast', label: 'Coast', hue: 'blue' },
			{ id: 'caves', label: 'Caves', hue: 'gray' },
		],
	},
	{ id: 'size', name: 'Size (m)', type: 'number', readOnly: true },
	// The reader's own: the one property they change.
	{ id: 'seen', name: 'Seen', type: 'checkbox' },
]

/** Plain text as a page: a paragraph per blank-line-separated part, none for no text. */
export function textDoc(text: string) {
	const parts = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
	if (!parts.length) return null
	return { type: 'doc', content: parts.map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })) }
}

/** The entries as rows, with each one's description as its page (`body`), never a property. */
export class CreatureSource extends MemorySource {
	// Made once: the page follows its document, so the same row gives the same object each time.
	#pages = new Map<string, ReturnType<typeof textDoc>>()
	constructor(entries: CreatureEntry[]) {
		super(
			FIELDS,
			entries.map((e) => ({ id: e.id, values: { name: e.name, habitat: e.habitat, size: e.size, seen: false } })),
		)
		for (const e of entries) this.#pages.set(e.id, textDoc(e.description))
		// The entries come from the API: no New row or Duplicate in the views.
		this.can.addRow = false
	}
	body(row: string) {
		return this.#pages.get(row) ?? null
	}
}
```

Text that is Markdown is read with `fromMarkdown(text, schema)` from `@parasolui/editor/markdown`
(`schema` from `@parasolui/editor/schema`), and `.toJSON()` gives its JSON. Make each page once
and return the same object for a row each time: the page follows its document, and a new object
reads as a new version.

Then lock the text with ViewHost's `pageText="read"`. The page shows the text, which can be
selected and copied but not changed, with no "Write, or type / for blocks" line, and a row with no
text (Stonebristle above) shows nothing under its properties. The properties stay editable, so
Seen can still be ticked:

<!-- snippet: src/guide/CreatureGuide.svelte#host -->
```svelte
<ViewHost source={creatures} {view} pageText="read" bind:opened />
```

Mark the properties that come from the API `readOnly`, as above, and leave editable only those that
are the person's own (Seen, a rating, notes). When nothing in the rows is the person's, use
`readOnly` on the ViewHost instead ([the section above](#rows-the-app-doesnt-own-a-read-only-view)):
it locks the page text the same way, along with everything else.

For more than text under the properties (a stats card, a map, a gallery), give ViewHost
`pageParts={{ body, bodyFlows: () => true }}`. `body` is drawn in place of the text and gets
the row's id and the text (`text` below) to place where it likes; `bodyFlows` keeps it in the
page's column:

<!-- snippet: src/guide/CreatureGuide.svelte#parts -->
```svelte
{#snippet statsCard(id: string, text: Snippet)}
	{@const e = statsOf(id)}
	{#if e}
		<MeterList label="Stats" items={[{ key: 'speed', label: 'Speed', value: e.speed }, { key: 'strength', label: 'Strength', value: e.strength }]} />
	{/if}
	{@render text()}
{/snippet}
```

A page that is the app's own from top to bottom (an email, a document viewer) is ViewHost's `page`
snippet instead, as [A row's page](#a-rows-page-and-previous-and-next) says.

## On a phone

On a phone the sidebar is a `SidebarDrawer`, and ViewHost's `onmenu` puts the button that opens it
at the start of the view's toolbar, so the screen has one bar:

<!-- snippet: src/guide/LibraryApp.svelte#drawer -->
```ts
const phone = $derived(viewport.size === 'phone')
let drawerOpen = $state(false)
```

The nav block above passes `onmenu={phone ? () => (drawerOpen = true) : undefined}` and closes
the drawer when a page is picked. On a phone a row's page is stacked in place of the view, with
Back.

A tap does what a click does, and in an editable view a click on a value edits it:

- In a List or on a board's card, a tap on a value edits it, and a tap on the title opens the row.
  Pass `clickToEdit={!phone}` so a tap anywhere on the item opens its row on a phone.
- In a Table, a tap on a value types into it, and a long press opens the row's menu. Pass
  `open={phone ? 'row' : 'button'}` so a tap opens the row instead.

A List or a Gallery suits a phone's first view: each row fits the screen's width. A Table keeps its
columns' widths and scrolls sideways inside its own scroller, so the page itself doesn't scroll
sideways, but a reader has to swipe across to see the columns. Make the List a starter view on
every screen (see `persistedViews` above) rather than a phone-only one.

## More

- The header of `src/ViewHost.svelte` documents each prop: the app's own row page (`page`), its
  row actions (`menu`, `host.selection()`), the toolbar's ⋯ menu (`exportCSV`, `moreMenu`),
  empty states, scope, and the rest.
- The header of `src/index.ts` covers sources that outlive a reload, addresses for several
  sections, actions over the selection, and the app's own kinds of property (`fieldKinds`).
- `apps/bench` is a whole database app on these parts: 20 pages over 12 collections in 5
  sections, links both ways, page text loaded on demand, and the collection of about 500,000 rows.
- The catalog (`npm run dev`) has a live example of each part.
