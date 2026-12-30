/**
 * A Block Tree workspace: pages inside pages, as Notion's, kept in a SQLite vault in this browser
 * (page-store.ts, run by the vault's worker). The pages are the kit's node tree (@parasolui/tree),
 * read whole when the vault opens; every change to it (a page added, moved, renamed, trashed) is
 * written back as it happens. A page's text is loaded when it's opened and saved by the editor
 * a moment after typing stops.
 *
 * The editor gets the tree as its pages service: `/page` makes a page inside the open one, its
 * page blocks show their pages' titles and icons, and deleting or moving one changes the tree.
 * This follows the kit's wiki demo (the catalog's Pages), on a database instead of localStorage.
 */
import { persisted } from '@parasolui/ui/persisted'
import { isNativeApp } from '../native'
import type { SectionStep } from '@parasolui/editor'
import type { Picture } from '@parasolui/ui/picture'
import type { MoveTo } from '../menus/rows'
import { iconOf, type IconValue } from '@parasolui/ui/icon-value'
import type { CoverHeight } from '@parasolui/ui/cover'
import { pagesService, type NodeIcon, type PagesService, type TreeNode } from '@parasolui/tree'
import { ReactiveTree } from '@parasolui/tree/svelte'
import { ContentTabs, keepTabs, keptTabs } from '@parasolui/ui/tab-strip'
import { workspaceKey, workspaces } from '../workspace/workspaces.svelte'
import { isNotes, setBlockVault, vaultFile } from '../workspace/roots'
import type { SearchOptions, SearchResult } from './search-index'
import { blocksOf, type PageVersion, type StoredFile, type StoredPage } from './page-store'
import { firstPages } from './first-pages'
import { firstFolder, folderSeed } from './notes'
import { Databases, type DbSeed } from './databases.svelte'
import type { MemoryRow } from '@parasolui/views'
import { setFormulaCell, setKeepChars, setRelationEditor } from './db-source.svelte'
import FormulaCell from '../../panes/blocks/FormulaCell.svelte'
import RelationPicker from '../../panes/blocks/RelationPicker.svelte'
import { hasRow, primaryField, type ViewKind } from '@parasolui/views/core'
import { pageEditor, rowPages } from '@parasolui/views'
import { pageText, pageTextOver, pageTextValue, withPageText, writingModes, type PageText, type PageTextStore } from '@parasolui/ui/writing'
import { toaster } from '../../toaster'
import { deliver } from '../export/export'
import { sent } from '../export/transfer'
import { linkPages, redrawLinks } from './page-links'
import { rowEditors } from './page-editing'
import { sync } from '../sync/sync.svelte'

export type PageNode = TreeNode & {
	icon?: NodeIcon
	/** The page's cover, with its framing. */
	picture?: Picture | null
	coverHeight?: CoverHeight
	/** Where its text is: the page's own id (a duplicate's text is copied to its own). */
	body?: string
	/** When it was made a favorite (ms): favorites list in that order. Left out when it isn't one. */
	favorite?: number
	/** When it was made and last changed (ms), from the vault. */
	created?: number
	modified?: number
	/** The page's own Font Size, Font Style and Text Width, over the app's (Settings › Writing). */
	text?: PageText
	/** A database that is a folder of notes (a Notes workspace): listed under Folders, opened as a list with the note beside it. */
	folder?: boolean
	/** A database that lives inside its parent page, shown by a database block there (not a page of its own in the sidebar's sense). */
	inline?: boolean
}

type Vault = Awaited<ReturnType<typeof import('../fs/sqlite-vault').openVault>>

const newPageId = () => crypto.randomUUID()
const isPageId = (k: string) => /^[0-9a-f-]{36}(\/.+)?$/.test(k)

/**
 * A database row's page as a tab's document: the database's id, a slash, the row's id. A row isn't
 * a node of the tree (its database keeps it), so its tab is named this way.
 */
export const rowKey = (db: string, row: string) => `${db}/${row}`
export const rowOf = (key: string | null | undefined) => (key && key.length > 37 && key[36] === '/' ? { db: key.slice(0, 36), row: key.slice(37) } : null)
/** The tree's node for a tab's document: the page itself, or a row's database. */
const nodeOf = (key: string) => rowOf(key)?.db ?? key

/** The path a note in `dir` means by a relative address ("../img/a%20b.png"). */
function within(dir: string, src: string): string {
	let path = src
	try {
		path = decodeURIComponent(src)
	} catch {
		// Not encoded: as written.
	}
	const out = path.startsWith('/') ? [] : dir.split('/').filter(Boolean)
	for (const part of path.split('/')) {
		if (part === '..') out.pop()
		else if (part && part !== '.') out.push(part)
	}
	return out.join('/')
}

/** What a block stores for a file kept in the workspace (`files` in the vault), before its id. */
const ATTACHMENT = 'attachment:'
const TABS = workspaceKey('parasol-writer:page-tabs')
/** What a Notes workspace's list pane shows besides a folder or All Notes. */
export const BOOKMARKS = 'bookmarks'
export const TAG = 'tag:'
const TAG_ICON: IconValue = { type: 'icon', name: 'lucide:hash' }
/** Typing keeps a version of a page at most this often. */
const VERSION_EVERY = 10 * 60_000

export type PeekAs = 'side' | 'center'

/** Whether the click being handled had ⌥ (Alt) held: the editor tells its pages service only which page, not how. */
let lastAlt = { alt: false, at: 0 }
if (typeof window !== 'undefined') {
	window.addEventListener('pointerdown', (e) => (lastAlt = { alt: e.altKey, at: e.timeStamp }), true)
	window.addEventListener('keydown', (e) => (lastAlt = { alt: false, at: e.timeStamp }), true)
	// The editor doesn't pass on every click on a page link (one it takes to focus itself or select the
	// block), so a ⌥-click (peek), ⌘-click or Ctrl-click (new tab) or middle-click (new tab behind) on a
	// page block or a page's `@` chip is taken here first.
	const linked = (e: MouseEvent) => {
		const el = (e.target as Element | null)?.closest?.('.pm-doc [data-page], .pm-doc [data-mention^="page:"]')
		const id = el?.getAttribute('data-page') ?? el?.getAttribute('data-mention')?.slice('page:'.length)
		return id && blockTree.status === 'ready' && (blockTree.tree.has(id) || blockTree.isDatabase(rowOf(id)?.db ?? '')) ? id : null
	}
	window.addEventListener(
		'click',
		(e) => {
			if (e.shiftKey || e.altKey === (e.metaKey || e.ctrlKey)) return
			const id = linked(e)
			if (!id) return
			e.preventDefault()
			const row = rowOf(id)
			// A row peeks inside its database's page; a Notes workspace has no peeks, so it just opens.
			if (e.altKey && row) blockTree.notes ? blockTree.go(id) : blockTree.openRow(row.db, row.row)
			else if (e.altKey) blockTree.openPeek(id)
			else blockTree.go(id, { newTab: true })
		},
		true,
	)
	window.addEventListener('auxclick', (e) => {
		const id = e.button === 1 ? linked(e) : null
		if (!id) return
		e.preventDefault()
		blockTree.go(id, { newTab: true, background: true })
	})
}
const altClick = () => lastAlt.alt && performance.now() - lastAlt.at < 1500

class BlockTree {
	status = $state<'idle' | 'loading' | 'ready' | 'failed'>('idle')
	error = $state('')
	/**
	 * The open pages, as tabs that split side by side or stacked (the kit's ContentTabs, drawn by
	 * DocGroups), each tab a page id. Kept per workspace, so a reload opens the same tabs.
	 */
	readonly tabs = new ContentTabs({ saved: keptTabs(TABS, isPageId, globalThis.localStorage) })
	/** The open page: the active tab's; null when there's none (every page in the trash). */
	get current(): string | null {
		return this.status === 'ready' ? (this.tabs.doc ?? null) : null
	}
	/** The open page when it's one of the tree's (not a database row's page); null otherwise. */
	get currentPage(): string | null {
		const c = this.current
		return c && !rowOf(c) ? c : null
	}
	/** Each page's last edit, and which editor made it: another editor showing that page reads it again. */
	edits = $state<Record<string, { n: number; by: string }>>({})
	/** Goes up by one when another tab changed the open page's text: its editor starts over from the vault. */
	rev = $state(0)
	/** Pages whose rows are open in the sidebar, and the page open last: kept per workspace. */
	private saved = persisted<{ open: string[]; last: string | null; recent?: string[] }>(workspaceKey('parasol-writer:pages'), { open: [], last: null, recent: [] })
	/** Each tab's pages in the order they were opened, and where in that the tab is: Back and Forward. Not kept through a reload. */
	private trail = $state<Record<string, { pages: string[]; at: number }>>({})
	/** When pages were changed in this session (ms), over what the vault said when it opened. */
	private stamps = $state<Record<string, number>>({})

	private vault: Vault | null = null
	/** Page texts read so far, by page id. */
	private docs = new Map<string, unknown>()
	/** Writes from this tab: each one waits for the one before, so they land in order. */
	private writing: Promise<unknown> = Promise.resolve()

	readonly tree = new ReactiveTree<PageNode>([], { newId: newPageId })
	readonly service: PagesService = {
		...pagesService(this.tree, {
			// ⌥-click (Alt-click) a page link or chip: the page opens in a peek, as Notion's side peek.
			open: (id, how) => (altClick() ? this.openPeek(id) : this.go(id, how)),
			copyBody: (from, to) => (this.copyDoc(from, to), to),
		}),
		// A page made from the editor (`/page`) gets its body and opens its parent's row, as one from the sidebar.
		create: (parent, init = {}) => this.make(parent, init),
	}

	/**
	 * Each tab group's peek: a page open beside that group's page (side peek, inside the group's own
	 * pane, so it stays with the tab that opened it) or over the window (center peek).
	 */
	peeks = $state<Record<string, { id: string; as: PeekAs }>>({})
	/** The active group's peek; null when none. */
	get peek(): { id: string; as: PeekAs } | null {
		return this.peeks[this.tabs.layout.activeId] ?? null
	}
	/** The page that had focus last, when it's a peeked one: the side pane shows that page. */
	focused = $state<string | null>(null)
	/** The page the side pane and the page commands act on: the peeked page while it has focus, else the open page. */
	get active(): string | null {
		const f = this.focused
		return f && this.live(f) && Object.values(this.peeks).some((p) => p.id === f) ? f : this.currentPage
	}
	/** The peek ⌥-click opens: the one used last, for every workspace. */
	private peekAs = persisted<PeekAs>('parasol-writer:peek-as', 'side')

	readonly page = $derived(this.currentPage ? (this.tree.get(this.currentPage) ?? null) : null)

	/** Opens the workspace's vault, with a first page in it the first time. */
	async open() {
		if (this.status !== 'idle') return
		this.status = 'loading'
		// What a note is drawn with, fetched while the vault opens: asked for as each is drawn, they
		// arrive one after the other (the note's page, then its editor).
		rowPages.preload()
		pageEditor.preload()
		try {
			const { openVault } = await import('../fs/sqlite-vault')
			this.vault = await openVault(vaultFile(workspaces.current), () => void this.reload(), 'blocks', (keys) => void this.take(keys))
			setBlockVault(this.vault)
			void navigator.storage?.persist?.().catch(() => {})
			this.notes = (await this.vault.call<string>('shape', isNotes() ? 'notes' : 'tree')) === 'notes'
			// A Notes workspace's folders are databases, and a folder holds folders (the tree's own rule is views and row pages only).
			if (this.notes) this.tree.kinds.add({ ...this.tree.kinds.get('database')!, children: ['view', 'page', 'database'], listed: ['view', 'database'] })
			let pages = await this.vault.call<StoredPage[]>('pages')
			if (!pages.length && !this.notes) pages = await this.plant()
			this.tree.load(pages as PageNode[])
			this.tree.subscribe((e) => {
				if (e.type === 'load') return
				redrawLinks()
				if (e.type === 'remove' && this.#taking) return void e.ids.forEach((id) => this.dbs.forget(id))
				if (e.type === 'purge' || e.type === 'remove') {
					for (const id of e.ids) this.dbs.drop(id)
					return void this.write('drop', e.ids)
				}
				this.write(
					'put',
					e.ids.flatMap((id) => (this.tree.has(id) ? [$state.snapshot(this.tree.get(id)!)] : [])),
				)
			})
			keepTabs(this.tabs, TABS, globalThis.localStorage)
			if (this.notes && !pages.length) await this.plantNotes()
			if (this.notes) await this.bringNotes()
			if (this.notes) await this.readTagIcons()
			this.prune()
			if (!this.tabs.has) {
				const last = this.saved.current.last
				const first = last && this.live(last) ? last : this.home()
				if (first) this.tabs.show(first)
			}
			this.status = 'ready'
			linkPages(this, altClick)
			this.readAll()
			if (this.notes) void sync.start({ vault: this.vault, file: vaultFile(workspaces.current), flush: () => this.saveTyped(), took: (keys) => this.take(keys) }).catch((e) => console.error('Sync couldn’t start', e))
			if (this.notes && isNativeApp()) void this.bringPack().catch((e) => console.error('The notes this build came with couldn’t be added', e))
		} catch (e) {
			this.error = e instanceof Error ? e.message : String(e)
			this.status = 'failed'
		}
	}

	/** A Notes workspace: folders of notes, no pages inside pages. Set when the vault opens. */
	notes = $state(false)
	/** A new Notes workspace: All Notes, and a first folder with Welcome and Block Examples in it. */
	private async plantNotes() {
		const id = newPageId()
		const { starterDocs } = await import('../starter')
		const docs = await starterDocs('notes', `page:${rowKey(id, 'examples')}`, (file) => this.saveFile(file))
		this.tree.create({ id: newPageId(), title: 'All Notes', kind: 'all-notes', icon: 'lucide:files' }, { parent: null })
		this.tree.create({ id, title: 'Notes', kind: 'database', folder: true }, { parent: null })
		this.dbs.get(id, firstFolder(docs), 'list').views.all
		this.shown.current = id
		this.tabs.show(rowKey(id, 'welcome'))
	}
	/** What a Notes workspace's list pane shows: a folder, or All Notes. Kept on this device. */
	private readonly shown = persisted<string>(workspaceKey('parasol-writer:notes-shown'), '')
	/** In a Notes workspace a folder, a database and All Notes are shown by the list pane, never as a tab's page. */
	private listed = (id: string) => {
		const n = this.notes ? this.tree.get(id) : undefined
		return !!n && (n.kind === 'all-notes' || (n.kind === 'database' && !n.inline))
	}
	/** The list pane's other lists: Bookmarks, and one tag's notes (`tag:<its name, lower case>`). */
	private special = (id: string) => this.notes && (id === BOOKMARKS || id.startsWith(TAG))
	listShown = (): string | null => {
		if (!this.notes || this.status !== 'ready') return null
		const s = this.shown.current
		if (s && this.special(s)) return s
		return s && this.listed(s) && !this.tree.isTrashed(s) ? s : (this.allNotes() ?? this.folders()[0]?.id ?? null)
	}
	/** The bookmarked notes (their row keys), newest first. Kept on this device, as a Markdown workspace's. */
	private readonly marks = persisted<string[]>(workspaceKey('parasol-writer:note-bookmarks'), [])
	bookmarks = (): string[] => this.marks.current
	isBookmarked = (key: string | null) => !!key && this.marks.current.includes(key)
	toggleBookmark(key: string) {
		this.marks.current = this.isBookmarked(key) ? this.marks.current.filter((k) => k !== key) : [key, ...this.marks.current]
	}
	/** Every tag the folders' notes have, by name, with how many notes carry it. A folder not read yet adds none until it is. */
	tags = (): { id: string; label: string; count: number }[] => {
		const out = new Map<string, { id: string; label: string; count: number }>()
		for (const n of this.folders()) {
			const db = this.dbs.get(n.id)
			if (!db.loaded) continue
			const field = db.source.fields.find((f) => f.id === 'tags' && f.type === 'multi')
			if (!field) continue
			const label = new Map((field.options ?? []).map((o) => [o.id, o.label]))
			for (const row of db.source.rows) {
				const v = db.source.cell(row, field.id).value
				for (const x of Array.isArray(v) ? v : []) {
					const name = label.get(String(x))
					if (!name) continue
					const t = out.get(name.toLowerCase()) ?? { id: name.toLowerCase(), label: name, count: 0 }
					t.count++
					out.set(t.id, t)
				}
			}
		}
		return [...out.values()].sort((a, b) => a.label.localeCompare(b.label))
	}
	/** Every row of every folder and database read so far (its key), for Search. One not read yet is asked for, and adds its rows once it is. */
	rowKeys = (): string[] => {
		const out: string[] = []
		for (const n of this.tree.all()) {
			if (n.kind !== 'database' || this.tree.isTrashed(n.id)) continue
			const db = this.dbs.get(n.id)
			if (db.loaded) for (const row of db.source.rows) out.push(rowKey(n.id, row))
		}
		return out
	}
	/**
	 * Reads every database a moment after the vault opens, so a link to a row shows its name and `@`
	 * finds every row. A tab kept on a row that turns out to be gone (in the Trash) closes then.
	 */
	private readAll() {
		const read = () => {
			for (const n of this.tree.all()) if (n.kind === 'database' && !this.tree.isTrashed(n.id)) void this.dbs.get(n.id).ready.then(() => (redrawLinks(), this.prune()))
		}
		if (typeof requestIdleCallback === 'function') requestIdleCallback(read, { timeout: 2000 })
		else setTimeout(read, 300)
	}
	/**
	 * The heading each row's page is zoomed into (its path of headings, outermost first), by row key:
	 * the person's own view of the page, kept on this device, as a Markdown workspace's Headings zoom.
	 */
	private readonly zoomed = persisted<Record<string, SectionStep[]>>(workspaceKey('parasol-writer:row-sections'), {})
	section = (key: string | null): SectionStep[] => (key ? (this.zoomed.current[key] ?? []) : [])
	setSection(key: string, path: SectionStep[] | null) {
		const { [key]: _, ...rest } = this.zoomed.current
		this.zoomed.current = path?.length ? { ...rest, [key]: path } : rest
	}
	/** Whether a row is a note: a row of a folder (not of a database such as Tasks). */
	isNote = (key: string | null) => {
		const r = rowOf(key)
		return !!r && this.notes && !!this.tree.get(r.db)?.folder
	}
	/** The name of the list the pane shows: a folder's or database's, a tag's, All Notes or Bookmarks. */
	listTitle(): string {
		const s = this.listShown()
		if (s === BOOKMARKS) return 'Bookmarks'
		if (s?.startsWith(TAG)) return this.tags().find((t) => t.id === s.slice(TAG.length))?.label ?? s.slice(TAG.length)
		const node = s ? this.get(s) : undefined
		return node?.kind === 'all-notes' ? 'All Notes' : node?.title || 'Notes'
	}
	/** The notes list pane, open or closed (the pane's own toggle, kept on this device). */
	readonly listOpen = persisted<boolean>(workspaceKey('parasol-writer:notes-list-open'), true)
	/** The lists shown wide (a table, a board): each folder, database or other list is narrow until expanded. Kept on this device. */
	private readonly wide = persisted<string[]>(workspaceKey('parasol-writer:notes-list-wide'), [])
	/** The pane's two widths, each as it was last dragged to. */
	private readonly widths = persisted<{ narrow: number; wide: number }>(workspaceKey('parasol-writer:notes-list-widths'), { narrow: 300, wide: 760 })
	get listWide(): boolean {
		const s = this.listShown()
		return !!s && this.wide.current.includes(s)
	}
	set listWide(on: boolean) {
		const s = this.listShown()
		if (s) this.wide.current = on ? [...this.wide.current.filter((id) => id !== s), s] : this.wide.current.filter((id) => id !== s)
	}
	/** The pane's width for the list it shows; a drag sets the width of that kind (narrow or wide). */
	get listSize(): number {
		return this.listWide ? this.widths.current.wide : this.widths.current.narrow
	}
	set listSize(size: number) {
		this.widths.current = { ...this.widths.current, [this.listWide ? 'wide' : 'narrow']: size }
	}
	/** The folders of a Notes workspace, as the sidebar lists them. */
	folders = (): PageNode[] => {
		const out: PageNode[] = []
		const walk = (parent: string | null) => {
			for (const n of this.tree.children(parent)) if (n.kind === 'database' && n.folder) (out.push(n), walk(n.id))
		}
		walk(null)
		return out
	}
	/** A folder's name with the folders it's inside: "Work / Projects". */
	folderPath = (id: string) => this.path(id).map((n) => n.title || 'Untitled').join(' / ')
	/** All Notes' page (a Notes workspace has one). */
	allNotes = (): string | null => this.tree.children(null).find((n) => n.kind === 'all-notes')?.id ?? null
	newFolder(title = 'Untitled Folder', parent: string | null = null): string {
		const id = newPageId()
		this.tree.create({ id, title, kind: 'database', folder: true }, { parent })
		this.dbs.get(id, folderSeed(), 'list').views.all
		if (parent) this.setOpen(parent, true)
		return id
	}
	/**
	 * Moves a note to another folder: its name, tags, icon, cover, text and every property the other
	 * folder has too (by its id, or its name and type) go with it. A tag the folder lacks is added to it.
	 * Its tab, if open, and its bookmark follow. The new row's key, or null.
	 */
	async moveNote(key: string, to: string): Promise<string | null> {
		const at = rowOf(key)
		if (!at || at.db === to || !this.tree.get(to)?.folder) return null
		const [a, b] = [this.dbs.get(at.db), this.dbs.get(to)]
		await Promise.all([a.ready, b.ready])
		if (!hasRow(a.source, at.row)) return null
		const body = await a.source.readText(at.row)
		const row = b.source.addRow()
		if (!row) return null
		const edits: { row: string; field: string; value: unknown }[] = []
		for (const f of a.source.fields) {
			if (f.auto === 'edited' || f.formula !== undefined) continue
			const g = b.source.fields.find((x) => x.id === f.id && x.type === f.type) ?? b.source.fields.find((x) => x.name === f.name && x.type === f.type && x.formula === undefined)
			if (!g) continue
			let value = a.source.cell(at.row, f.id).value as unknown
			if (value == null || value === '') continue
			if (f.type === 'choice' || f.type === 'multi') {
				const from = new Map((f.options ?? []).map((o) => [o.id, o]))
				const have = [...(b.source.fields.find((x) => x.id === g.id)?.options ?? [])]
				const map = (v: unknown) => {
					const o = from.get(String(v))
					if (!o) return null
					let t = have.find((x) => x.label.toLowerCase() === o.label.toLowerCase())
					if (!t) have.push((t = { ...o, id: have.some((x) => x.id === o.id) ? crypto.randomUUID().slice(0, 8) : o.id }))
					return t.id
				}
				value = Array.isArray(value) ? value.map(map).filter((v) => v !== null) : map(value)
				if (have.length !== (g.options ?? []).length) b.source.updateField(g.id, { options: have })
			}
			edits.push({ row, field: g.id, value })
		}
		b.source.write(edits as Parameters<typeof b.source.write>[0], 'Move note')
		if (body) b.source.setBody(row, body)
		// In its new folder before it leaves the old one: closing the app in between can't lose it.
		try {
			await b.save()
		} catch {
			b.source.removeForGood([row])
			return null
		}
		const next = rowKey(to, row)
		if (this.isBookmarked(key)) this.marks.current = this.marks.current.map((k) => (k === key ? next : k))
		const open = this.tabs.keys.includes(key)
		const front = this.current === key
		a.source.removeForGood([at.row])
		// Its versions (Page History) and the heading it's zoomed into follow it.
		void this.write('moveVersions', key, next).then(() => this.versionsRev++)
		if (this.section(key).length) (this.setSection(next, this.section(key)), this.setSection(key, null))
		if (front) this.go(next)
		else if (open) this.go(next, { newTab: true, background: true })
		this.prune()
		toaster.success(`Moved to “${this.tree.get(to)?.title || 'Untitled'}”`)
		return next
	}
	/** The Tasks database (Status, Due, Priority, a board and a calendar), for a Notes workspace's + beside Databases. */
	async newTasks() {
		const { tasksSeed } = await import('./samples')
		this.go(this.newDatabase(null, { title: 'Tasks', icon: '✅', seed: tasksSeed() }))
	}
	/** The folder whose page should add a note and open it beside its list (New Note). */
	noteAsk = $state<string | null>(null)
	/** A note just made with its list shut: its page's title takes the caret once it's drawn. */
	nameAsk = $state<string | null>(null)
	/** New Note: in the folder the list pane shows (the first folder, from All Notes); the pane's view adds it and it opens. `here` adds to whatever the pane shows, a database's row too. */
	newNote(here = false): void {
		const shown = this.listShown()
		const folder = (shown && (here ? this.isDatabase(shown) : this.tree.get(shown)?.folder) ? shown : null) ?? this.folders()[0]?.id ?? this.newFolder('Notes')
		this.shown.current = folder
		// The list opening would end Focus Mode; its pane adds the note while it's shut, too.
		if (!writingModes.focus) this.listOpen.current = true
		this.noteAsk = folder
	}

	/** The first pages of a new Block Tree: a welcome page with one page inside it. */
	private async plant(): Promise<StoredPage[]> {
		const { pages, docs } = await firstPages(newPageId, (file) => this.saveFile(file))
		await this.vault!.call('put', pages)
		for (const [id, doc] of docs) await this.vault!.call('setDoc', id, doc, blocksOf(doc))
		return pages
	}

	/** Another tab changed the vault: the tree is read again, and the open page's text if this tab isn't in front. */
	private async reload() {
		if (!this.vault || this.status !== 'ready') return
		const pages = await this.vault.call<StoredPage[]>('pages')
		this.tree.insert(pages as PageNode[])
		const gone = this.tree
			.all()
			.filter((n) => !pages.some((p) => p.id === n.id))
			.map((n) => n.id)
		if (gone.length) this.tree.remove(gone)
		this.prune()
		this.docs.clear()
		// A tab that isn't in front reads its open pages and databases again; the one being typed in keeps its own.
		if (document.visibilityState !== 'visible') {
			this.dbs.clear()
			this.rev++
		}
	}

	/** Pages gone on another device are being taken out: the vault has let go of them already. */
	#taking = false
	/** Another device's changes are in the vault (sync/): what's open shows them. `keys` are sync's items (sync/vault-sync.ts). */
	async take(keys: string[]) {
		if (!this.vault || this.status !== 'ready') return
		const pages = new Set<string>()
		const rows = new Map<string, Set<string>>()
		const of = (db: string) => rows.get(db) ?? (rows.set(db, new Set()), rows.get(db)!)
		const views: string[] = []
		for (const key of keys) {
			const [kind, rest] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]
			const row = rest.indexOf('/')
			if (kind === 'page') pages.add(rest)
			else if (kind === 'rec' || kind === 'text') of(rest.slice(0, row)).add(rest.slice(row + 1))
			else if (kind === 'db' || kind === 'order') of(rest)
			else if (kind === 'kept' && rest.startsWith('views:')) views.push(rest.slice(6))
			else if (kind === 'doc') {
				this.docs.delete(rest)
				this.edits[rest] = { n: (this.edits[rest]?.n ?? 0) + 1, by: 'sync' }
			}
		}
		if (pages.size) {
			const all = (await this.vault.call<StoredPage[]>('pages')).filter((p) => pages.has(p.id))
			this.tree.insert(all as PageNode[])
			const gone = [...pages].filter((id) => this.tree.has(id) && !all.some((p) => p.id === id))
			this.#taking = true
			try {
				if (gone.length) this.tree.remove(gone)
			} finally {
				this.#taking = false
			}
		}
		await Promise.all([...rows].map(([db, ids]) => this.dbs.take(db, [...ids])))
		await Promise.all(views.map((db) => this.dbs.takeViews(db)))
		if (keys.includes('setting:tag-icons')) await this.readTagIcons()
		if (keys.some((k) => k.startsWith('rec:'))) this.dbs.trashRev++
		if (keys.some((k) => k.startsWith('ver:'))) this.versionsRev++
		redrawLinks()
		this.prune()
	}

	/** Keeps a file in the workspace (a recording): what a page's block stores to name it. */
	async saveFile(file: File): Promise<string> {
		if (!this.vault) throw new Error('Open a workspace to add a file')
		const id = crypto.randomUUID()
		await this.vault.call('putFile', id, file.name, file.type || 'application/octet-stream', new Uint8Array(await file.arrayBuffer()))
		return `${ATTACHMENT}${id}`
	}
	/** A kept file's bytes by what the block stores, or null for any other address. */
	file(src: string): Promise<Blob> | null {
		const vault = this.vault
		if (!vault || !src.startsWith(ATTACHMENT)) return null
		const id = src.slice(ATTACHMENT.length)
		return sync.file(id).then(() => vault.call<StoredFile | null>('file', id)).then((f) => {
			if (!f) throw new Error('This file is no longer in the workspace')
			return new File([f.data as BlobPart], f.name, { type: f.type })
		})
	}

	/** One of the workspace's own settings, kept in its vault (so in its backups); nothing when it has none. */
	async setting(key: string): Promise<unknown> {
		const json = await this.vault?.call<string | undefined>('setting', key)
		try {
			return json ? JSON.parse(json) : undefined
		} catch {
			return undefined
		}
	}
	setSetting(key: string, value: unknown) {
		return this.write('setSetting', key, JSON.stringify(value))
	}

	/** A write to the vault, after the ones before it. A failure is said once, not thrown. */
	private write(op: string, ...args: unknown[]) {
		const vault = this.vault
		if (!vault) return Promise.resolve()
		this.writing = this.writing.then(() => vault.call(op, ...args)).catch((e) => console.error('Block Tree: a save failed', e))
		return this.writing
	}

	/** Every change so far is in the vault: pages, and databases' rows with their pages. */
	flush = async () => {
		await this.dbs.saveNow()
		await this.writing
	}

	/** As `flush`, with what's typed in the open notes and not handed over yet. */
	saveTyped = async () => {
		for (const editor of rowEditors.values()) editor.flush()
		await this.flush()
	}

	children = (id: string | null) => this.tree.children(id)
	hasChildren = (id: string) => this.tree.hasChildren(id)
	get = (id: string) => this.tree.get(id)
	path = (id: string) => this.tree.path(id)
	title = (id: string) => {
		const r = rowOf(id)
		if (!r) return this.tree.get(id)?.title || 'Untitled'
		const { source } = this.dbs.get(r.db)
		const f = primaryField(source)
		const v = f && hasRow(source, r.row) ? source.cell(r.row, f.id).value : ''
		return (typeof v === 'string' && v) || 'Untitled'
	}

	/** A page's text, read from the vault the first time it's asked for. */
	async doc(id: string): Promise<unknown> {
		if (this.docs.has(id)) return this.docs.get(id)
		const doc = (await this.vault?.call('doc', id)) ?? null
		this.docs.set(id, doc)
		return doc
	}
	/** A page's text from an editor (`by`, its own name); the page's other editors read it again. */
	setDoc(id: string, doc: unknown, by = '') {
		if (!this.tree.has(id)) return
		// Page History: the text as it was is kept before the first change, then at most every 10 minutes.
		const before = this.docs.get(id)
		const now = Date.now()
		if (before && now - (this.versioned[id] ?? 0) > VERSION_EVERY) {
			this.versioned[id] = now
			void this.write('saveVersion', id, now, before, this.title(id)).then(() => this.versionsRev++)
		}
		this.edits[id] = { n: (this.edits[id]?.n ?? 0) + 1, by }
		this.stamps[id] = Date.now()
		this.docs.set(id, doc)
		void this.write('setDoc', id, doc, blocksOf(doc))
	}
	/** When each page's last version was taken in this session (ms). */
	private versioned: Record<string, number> = {}
	/** How often each row's page was put back to a version: its editor opens again, rather than taking the older text for a late copy of its own save. */
	readonly restored = $state<Record<string, number>>({})
	/** Goes up when a version is kept, named or deleted: the Page History tab reads again. */
	versionsRev = $state(0)
	/** A page's earlier versions, newest first. */
	versions = async (id: string): Promise<PageVersion[]> => (this.vault ? (await this.flush(), this.vault.call<PageVersion[]>('versions', id)) : [])
	version = async (id: string, at: number): Promise<unknown> => this.vault?.call('version', id, at) ?? null
	/**
	 * A database row's page (a note) was edited: versions are kept of it as of a page, under its row
	 * key, by the same rule (the text as it was before the first change, then at most every 10 minutes).
	 */
	private rowEdited(db: string, row: string, before: unknown) {
		const key = rowKey(db, row)
		const now = Date.now()
		if (!before || now - (this.versioned[key] ?? 0) <= VERSION_EVERY) return
		this.versioned[key] = now
		void this.write('saveVersion', key, now, $state.snapshot(before), this.title(key)).then(() => this.versionsRev++)
	}
	/** A page's or a row's text as it is now. */
	private async textNow(id: string): Promise<unknown> {
		const r = rowOf(id)
		if (!r) return this.doc(id)
		const db = this.dbs.get(r.db)
		await db.ready
		await db.source.loadBody(r.row)
		return db.source.plainText(r.row)
	}
	/** Save Snapshot: the page (or the row's page) as it is now, kept until it's deleted, with a name if given. True when one was kept (a page with no text has nothing to keep). */
	async snapshot(id: string, label = ''): Promise<boolean> {
		const doc = await this.textNow(id)
		if (!doc) return false
		await this.write('saveVersion', id, Date.now(), doc, this.title(id), label.trim())
		this.versionsRev++
		return true
	}
	/** Restores a version: the page as it is now is kept as a version first, so the restore can be taken back. */
	async restoreVersion(id: string, at: number) {
		const [doc, now] = [await this.version(id, at), await this.textNow(id)]
		if (!doc) return
		if (now) await this.write('saveVersion', id, Date.now(), now, this.title(id))
		this.versioned[id] = Date.now()
		const r = rowOf(id)
		if (r) {
			this.dbs.get(r.db).source.setBody(r.row, doc)
			this.restored[id] = (this.restored[id] ?? 0) + 1
		} else {
			this.docs.delete(id) // no second copy of the text just kept
			this.setDoc(id, doc, 'history')
		}
		this.versionsRev++
	}
	async dropVersion(id: string, at: number) {
		await this.write('dropVersion', id, at)
		this.versionsRev++
	}
	private async copyDoc(from: string, to: string) {
		const doc = await this.doc(from)
		if (doc) this.setDoc(to, doc)
	}

	/** The notes and pages with the words in their title, tags or text, best first (search-index.ts). What was just typed is saved first, so it's found. */
	search = async (query: string, options: SearchOptions = {}): Promise<SearchResult> => {
		if (!this.vault || !query.trim()) return { hits: [], total: 0 }
		await this.flush().catch(() => {})
		return this.vault.call<SearchResult>('search', query, options)
	}

	rename(id: string, title: string) {
		this.tree.rename(id, title)
	}
	/** A folder's, page's or database's icon: its own, else what kind of thing it is. */
	iconOf(n: PageNode): IconValue {
		return iconOf(n.icon) ?? { type: 'icon', name: n.kind === 'all-notes' ? 'lucide:files' : n.kind !== 'database' ? 'lucide:file-text' : n.folder ? 'lucide:folder' : 'lucide:database' }
	}
	/** Tags' own icons, by tag id (its name, lower case): one of the workspace's settings, so in its backups and its sync. */
	private tagIcons = $state.raw<Record<string, IconValue>>({})
	tagIcon(id: string): IconValue {
		return this.tagIcons[id] ?? TAG_ICON
	}
	setTagIcon(id: string, icon: IconValue | null) {
		const { [id]: _, ...rest } = this.tagIcons
		this.tagIcons = icon ? { ...rest, [id]: icon } : rest
		void this.setSetting('tag-icons', this.tagIcons)
	}
	private async readTagIcons() {
		const kept = await this.setting('tag-icons')
		this.tagIcons = kept && typeof kept === 'object' ? (kept as Record<string, IconValue>) : {}
	}
	setIcon(id: string, icon: NodeIcon | null) {
		this.tree.update(id, { icon: icon ?? undefined })
	}
	setCover(id: string, picture: Picture | null) {
		this.tree.update(id, { picture })
	}
	setCoverHeight(id: string, height: CoverHeight) {
		this.tree.update(id, { coverHeight: height })
	}

	/** A new empty page inside `parent` (or at the top), last, opened. */
	add(parent: string | null): string {
		const id = this.make(parent)
		this.go(id)
		return id
	}
	private make(
		parent: string | null,
		init: {
			title?: string
			icon?: NodeIcon
			kind?: string
			after?: string | null
		} = {},
	): string {
		const { after, title = '', icon, kind = 'page' } = init
		const id = newPageId()
		this.tree.create({ id, title, kind, body: id, ...(icon !== undefined && { icon }) }, { parent, ...(after !== undefined && { after }) })
		if (parent) this.setOpen(parent, true)
		return id
	}

	/**
	 * Duplicate: a copy of a page or a database after it, with everything inside it. Each copied
	 * database gets its own rows and views, and the copies' text points at the copies: a page block,
	 * a link or a database block that named one of the copied pages names its copy.
	 */
	duplicate(id: string): string | null {
		const top = this.tree.get(id)
		if (!top) return null
		const made = new Map<string, string>()
		const copy = (from: string, parent: string | null, place: { after?: string }) => {
			const { id: _i, parent: _p, order: _o, trashed: _t, favorite: _f, created: _c, modified: _m, body, ...fields } = $state.snapshot(this.tree.get(from)!) as PageNode
			const to = newPageId()
			made.set(from, to)
			this.tree.create({ ...fields, id: to, ...(body !== undefined && { body: to }) }, { parent, ...place })
			for (const k of this.tree.children(from)) copy(k.id, to, {})
		}
		copy(id, top.parent, { after: id })
		const renamed = (doc: unknown) => {
			let json = JSON.stringify(doc)
			for (const [from, to] of made) json = json.replaceAll(from, to)
			return JSON.parse(json)
		}
		void (async () => {
			await this.flush()
			for (const [from, to] of made) if (this.isDatabase(from)) await this.dbs.copy(from, to)
			for (const [from, to] of made) {
				if (this.isDatabase(from)) continue
				const doc = await this.doc(from)
				if (doc) this.setDoc(to, renamed(doc), 'duplicate')
			}
		})().catch((e) => toaster.error(e instanceof Error ? e.message : String(e)))
		return made.get(id)!
	}

	/** Moves a page to the trash (with the pages inside it); another page opens if it was the open one. The toast's Undo (or ⌘Z) puts it back. */
	trash(id: string) {
		const open = this.current !== null && (this.current === id || this.path(nodeOf(this.current)).some((n) => n.id === id))
		const parent = this.tree.get(id)?.parent ?? null
		const title = this.title(id)
		if (!this.tree.trash(id)) return
		this.prune(parent)
		toaster.success(`Moved “${title}” to the Trash`, { action: { label: 'Undo', undo: true, onClick: () => (this.restore(id), open && this.go(id)) } })
	}
	restore(id: string) {
		this.tree.restore(id)
	}
	/** Deletes a trashed page for good, with the pages inside it. */
	purge(id: string) {
		this.tree.purge(id)
	}
	trashed = () => this.tree.trashed()

	/**
	 * A page dragged in the sidebar: before or after another page (beside it, under the same parent),
	 * or inside it (last, its row opened). The tree refuses a page into itself or a page inside it.
	 */
	move(id: string, to: string, zone: 'before' | 'inside' | 'after') {
		const target = this.tree.get(to)
		if (!target || id === to) return
		// A Notes workspace: only a folder goes inside a folder, and only folders are inside one.
		if (this.notes && (zone === 'inside' ? !(target.folder && this.tree.get(id)?.folder) : !!target.parent && !this.tree.get(id)?.folder)) return
		if (zone === 'inside') {
			if (this.tree.move(id, to, {})) this.setOpen(to, true)
		} else this.tree.move(id, target.parent, zone === 'before' ? { before: to } : { after: to })
	}

	/**
	 * Export to Markdown (export-pages.ts): a page and the pages inside it, or every page (null), as
	 * `.md` files with the pages inside each in a folder named for it; one page alone is its `.md`.
	 */
	async exportMarkdown(id: string | null) {
		try {
			const { exportBlob } = await import('./export-pages')
			await this.flush()
			const src = { children: (p: string | null) => this.tree.children(p), doc: (p: string) => this.doc(p) }
			const { blob, name, count } = await exportBlob(src, id ? [id] : null, id ? this.title(id) : workspaces.info.name)
			sent(await deliver(blob, name), count === 1 ? 'Exported the page' : `Exported ${count} pages`)
		} catch (e) {
			toaster.error(e instanceof Error ? e.message : String(e))
		}
	}

	/**
	 * Export to Markdown in a Notes workspace: a note (its row key), a folder with the folders inside
	 * it, or every folder (null). Each note is a `.md` file in its folder's folder, its tags and
	 * when it was made in its front matter, its pictures beside it.
	 */
	async exportNotes(target: string | null) {
		try {
			const { exportBlob } = await import('./export-pages')
			const { srcOf } = await import('@parasolui/ui/picture')
			await this.flush()
			const folders = this.folders()
			await Promise.all(folders.map((f) => this.dbs.get(f.id).ready))
			const isFolder = (id: string) => !!this.tree.get(id)?.folder
			const cell = (key: string, field: string) => {
				const r = rowOf(key)!
				const s = this.dbs.get(r.db).source
				return s.fields.some((f) => f.id === field) ? s.cell(r.row, field).value : null
			}
			const src = {
				children: (p: string | null) => {
					const inside = this.tree.children(p).filter((n) => n.kind === 'database' && n.folder).map((n) => ({ id: n.id, title: n.title || 'Untitled' }))
					if (!p) return inside
					const s = this.dbs.get(p).source
					const cover = s.fields.find((f) => f.pageCover)
					const notes = s.rows.map((row) => {
						const key = rowKey(p, row)
						const pic = cover ? srcOf(s.cell(row, cover.id).value as Parameters<typeof srcOf>[0]) : null
						return { id: key, title: this.title(key), icon: cell(key, 'icon') ?? undefined, picture: pic ? { src: pic } : null }
					})
					return [...notes, ...inside]
				},
				doc: async (id: string): Promise<unknown> => {
					const r = rowOf(id)
					return r ? this.dbs.get(r.db).source.readText(r.row) : null
				},
				folder: isFolder,
				front: (id: string) => {
					const r = rowOf(id)
					if (!r) return []
					const s = this.dbs.get(r.db).source
					const field = s.fields.find((f) => f.id === 'tags')
					const v = cell(id, 'tags')
					const tags = (Array.isArray(v) ? v : []).map((x) => field?.options?.find((o) => o.id === String(x))?.label ?? String(x))
					const made = cell(id, 'created')
					return [tags.length ? `tags: [${tags.map((t) => JSON.stringify(t)).join(', ')}]` : '', typeof made === 'string' && made ? `created: ${made}` : ''].filter(Boolean)
				},
			}
			const { blob, name, count } = await exportBlob(src, target ? [target] : null, target ? this.title(target) : workspaces.info.name)
			sent(await deliver(blob, name), count === 1 ? 'Exported the note' : `Exported ${count} notes`)
		} catch (e) {
			toaster.error(e instanceof Error ? e.message : String(e))
		}
	}

	/**
	 * Brings in the notes of a Notes workspace made when it kept Markdown files, once: each file is a
	 * note in a folder named for the file's folder (folders inside folders as they were; notes that
	 * were in no folder go to "Notes"), with its tags, text and times.
	 */
	private async bringNotes() {
		const old = (await this.vault!.call<{ path: string; text: string; created: number; modified: number }[]>('oldNotes')).filter((n) => !n.path.split('/').some((part) => part.startsWith('.')))
		if (!old.length) return
		await this.bring(old)
		toaster.success(old.length === 1 ? 'Brought in 1 note from this workspace’s Markdown files' : `Brought in ${old.length} notes from this workspace’s Markdown files`)
	}

	/**
	 * Import Notes…: Markdown files, or zips of them (an Export's, another app's), into a folder, a
	 * zip's folders inside it. An image goes in the note's own text, and any other file a note shows
	 * is kept in the workspace, as when they're added by hand.
	 */
	async importNotes(into: string | null = null): Promise<void> {
		const { incoming, pickFiles } = await import('../export/import')
		const picked = await pickFiles()
		if (!picked.length) return
		try {
			const text = new TextDecoder()
			const now = Date.now()
			const all = await incoming(picked)
			const isNote = (path: string) => /\.(md|markdown|txt)$/i.test(path)
			const notes = all.filter((f) => isNote(f.path)).map((f) => ({ path: f.path, text: typeof f.data === 'string' ? f.data : text.decode(f.data), created: now, modified: now }))
			if (!notes.length) return void toaster.error('There were no notes in that file.')
			const files = new Map(all.filter((f) => !isNote(f.path)).map((f) => [f.path, f.data]))
			const shown = this.listShown()
			const folder = into ?? (shown && this.tree.get(shown)?.folder ? shown : null) ?? this.folders()[0]?.id ?? this.newFolder('Notes')
			await this.bring(notes, folder, files)
			// Folders that came with them show.
			if (this.hasChildren(folder)) this.setOpen(folder, true)
			this.go(folder)
			toaster.success(`Imported ${notes.length} ${notes.length === 1 ? 'note' : 'notes'} into ${this.title(folder) || 'Untitled'}`)
		} catch (e) {
			toaster.error(e instanceof Error ? e.message : String(e))
		}
	}

	/** Markdown files as notes, each in a folder named for the file's own (inside `into`, when given), with the files they show (`files`, by path). */
	private async bring(old: { path: string; text: string; created: number; modified: number }[], into: string | null = null, files: Map<string, Uint8Array | string> = new Map()) {
		const [{ readNote }, { docJSON, pageSchemaWith }, { tagsOf }, { NOTE_FIELDS, folderViews }] = await Promise.all([import('../markdown/note-file'), import('@parasolui/editor'), import('../workspace/tags'), import('./notes')])
		const schema = pageSchemaWith({ footnotes: true })
		const byFolder = new Map<string, typeof old>()
		for (const n of old) {
			const dir = n.path.replace(/^\/+/, '').split('/').slice(0, -1).join('/')
			byFolder.set(dir, [...(byFolder.get(dir) ?? []), n])
		}
		const made = new Map<string, string>()
		const fresh = new Set<string>()
		const folderFor = (dir: string): string | null => {
			if (!dir) return into
			if (made.has(dir)) return made.get(dir)!
			const parts = dir.split('/')
			const parent = folderFor(parts.slice(0, -1).join('/'))
			const have = this.tree.children(parent).find((n) => n.folder && n.title === parts.at(-1))
			const id = have?.id ?? newPageId()
			if (!have) (this.tree.create({ id, title: parts.at(-1)!, kind: 'database', folder: true }, { parent }), fresh.add(id), byFolder.has(dir) || this.dbs.get(id, folderSeed(), 'list').views.all)
			made.set(dir, id)
			return id
		}
		for (const [dir, notes] of byFolder) {
			const tags = new Map<string, { id: string; label: string; hue: 'gray' }>()
			const bodies: Record<string, unknown> = {}
			const rows: MemoryRow[] = []
			for (const n of notes) {
				const id = crypto.randomUUID()
				let doc: unknown = null
				try {
					doc = docJSON(readNote(n.text, schema).doc)
				} catch {
					doc = { type: 'doc', content: [{ type: 'paragraph', content: n.text ? [{ type: 'text', text: n.text }] : [] }] }
				}
				bodies[id] = files.size ? await this.withFiles(doc, dir, files) : doc
				const named = tagsOf(n.text)
				for (const t of named) if (!tags.has(t.toLowerCase())) tags.set(t.toLowerCase(), { id: t.toLowerCase(), label: t, hue: 'gray' })
				const at = (ms: number) => new Date(ms || Date.now()).toISOString()
				rows.push({ id, values: { name: n.path.split('/').pop()!.replace(/\.(md|markdown|txt)$/i, ''), tags: named.map((t) => t.toLowerCase()), created: at(n.created), edited: at(n.modified || n.created) } })
			}
			const folder = folderFor(dir) ?? this.tree.children(null).find((n) => n.folder)?.id ?? this.newFolder('Notes')
			const seedFields = NOTE_FIELDS().map((f) => (f.id === 'tags' ? { ...f, options: [...tags.values()] } : f))
			const db = fresh.has(folder) ? this.dbs.get(folder, { fields: seedFields, rows, bodies, views: folderViews }, 'list') : this.dbs.get(folder)
			await db.ready
			if (!fresh.has(folder)) {
				// A folder that was already here: the notes are added to it, and the tags it lacks.
				const field = db.source.fields.find((f) => f.id === 'tags')
				const have = [...(field?.options ?? [])]
				for (const t of tags.values()) if (!have.some((o) => o.id === t.id || o.label.toLowerCase() === t.id)) have.push(t)
				if (field && have.length !== (field.options ?? []).length) db.source.updateField('tags', { options: have })
				db.source.quiet = true
				db.source.put(rows)
				for (const [row, doc] of Object.entries(bodies)) db.source.setBody(row, doc)
				db.source.quiet = false
			}
			db.views.all
			await db.save()
		}
	}
	/** A note's document with the files beside it brought along: an image inside the text, any other file kept in the workspace. */
	private async withFiles(doc: unknown, dir: string, files: Map<string, Uint8Array | string>): Promise<unknown> {
		type Json = { attrs?: Record<string, unknown>; content?: Json[] }
		const { dataUrl } = await import('../starter')
		const { mimeOf } = await import('../export/import')
		const walk = async (n: Json): Promise<Json> => {
			const content = n.content && (await Promise.all(n.content.map(walk)))
			const src = n.attrs?.src
			const path = typeof src === 'string' && !/^[a-z][a-z0-9+.-]*:/i.test(src) ? within(dir, src) : null
			const data = path === null ? undefined : files.get(path)
			if (data === undefined) return content ? { ...n, content } : n
			const file = new File([data as BlobPart], path!.split('/').pop()!, { type: mimeOf(path!) })
			return { ...n, ...(content && { content }), attrs: { ...n.attrs, src: file.type.startsWith('image/') ? await dataUrl(file) : await this.saveFile(file) } }
		}
		return walk(doc as Json)
	}

	/**
	 * Notes a build of the phone app came with (`IOS_BRING_IN` in build/ios-phone.sh): a folder of
	 * them, added once to the Notes workspace that is open, and not again when it's deleted.
	 */
	private async bringPack(): Promise<void> {
		const res = await fetch('/bring-in.json').catch((): null => null)
		if (!res?.ok || !res.headers.get('content-type')?.includes('json')) return
		const pack = (await res.json()) as { id: string; folder: string; notes: { id: string; title: string; at: string; body: unknown }[] }
		const done = persisted<string[]>('parasol-writer:brought-in', [])
		if (done.current.includes(pack.id)) return
		const { NOTE_FIELDS, folderViews } = await import('./notes')
		if (!this.tree.has(pack.id)) this.tree.create({ id: pack.id, title: pack.folder, kind: 'database', folder: true }, { parent: null })
		const db = this.dbs.get(pack.id, {
			fields: NOTE_FIELDS(),
			rows: pack.notes.map((n) => ({ id: n.id, values: { name: n.title, tags: [] as string[], created: n.at, edited: n.at } })),
			bodies: Object.fromEntries(pack.notes.map((n) => [n.id, n.body])),
			views: folderViews,
		}, 'list')
		await db.ready
		db.views.all
		await db.save()
		await this.flush()
		done.current = [...done.current, pack.id]
	}

	/** Opens a page, showing it in the sidebar (its parents' rows open). */
	/** Opens a page in a peek (`as`, else the one used last). The open page itself just stays. */
	openPeek(id: string, as: PeekAs = this.peekAs.current, group = this.tabs.layout.activeId) {
		if (id === this.tabs.layout.groupOf(group)?.tabs.doc) return this.closePeek(group)
		this.peekAs.current = as
		this.peeks[group] = { id, as }
	}
	closePeek(group = this.tabs.layout.activeId) {
		if (this.focused === this.peeks[group]?.id) this.focused = null
		delete this.peeks[group]
	}

	/**
	 * Opens a page in the active tab, as a browser does (even one open in another tab, so a page can be
	 * open in two), or in a new tab (`newTab`: ⌘-click or Ctrl-click; `background` leaves the open tab
	 * in front). Its parents' rows open in the sidebar. (ContentTabs' `show` and `openNew` go to a
	 * tab that has the page instead, as an editor's do, so the layout is asked directly.)
	 */
	go(id: string | null, how: { newTab?: boolean; background?: boolean } = {}) {
		if (id && (this.special(id) || (this.listed(id) && !this.tree.isTrashed(id)))) {
			this.shown.current = id
			this.listOpen.current = true
			return
		}
		if (!id || !this.live(id)) return
		if (this.peek && this.peek.id === id && !how.background) this.closePeek()
		const here = !how.newTab || !this.tabs.has
		const from = here ? this.tabs.doc : undefined
		this.tabs.layout.open(id, here ? 'here' : how.background ? 'background' : 'new')
		if (!how.background) this.visit(id, from)
		if (!rowOf(id)) this.saved.current.recent = [id, ...(this.saved.current.recent ?? []).filter((r) => r !== id)].slice(0, 30)
		this.saved.current.last = id
		for (const n of this.path(nodeOf(id)).slice(0, -1)) this.setOpen(n.id, true)
	}
	/** The tab in front (its id), for its trail. */
	private get tab(): string | undefined {
		return this.tabs.layout.group.tabs.active
	}
	/** A page opened in the tab in front: it goes on the tab's trail, after where the tab is (what was ahead is dropped). */
	private visit(id: string, from?: string) {
		const tab = this.tab
		if (!tab) return
		const t = (this.trail[tab] ??= { pages: from && from !== id ? [from] : [], at: from && from !== id ? 0 : -1 })
		if (t.pages[t.at] === id) return
		t.pages = [...t.pages.slice(0, t.at + 1), id]
		t.at = t.pages.length - 1
	}
	/** The page Back (-1) or Forward (1) would open in the tab in front: the nearest one that still exists. */
	private step(by: 1 | -1): number {
		const t = this.tab ? this.trail[this.tab] : undefined
		if (!t) return -1
		for (let i = t.at + by; i >= 0 && i < t.pages.length; i += by) if (this.live(t.pages[i]!)) return i
		return -1
	}
	canGo = (by: 1 | -1) => this.step(by) >= 0
	/** Back (-1) or Forward (1) in the tab in front, as a browser's. */
	travel(by: 1 | -1) {
		const at = this.step(by)
		const t = this.tab ? this.trail[this.tab] : undefined
		if (at < 0 || !t) return
		t.at = at
		this.tabs.layout.open(t.pages[at]!, 'here')
	}
	/** The pages opened last, newest first, without the open one. */
	recents = (limit = 10): string[] => (this.saved.current.recent ?? []).filter((id) => id !== this.current && this.live(id)).slice(0, limit)
	/** The favorites, in the order they were added. */
	favorites = (): PageNode[] =>
		this.tree
			.all()
			.filter((n) => n.favorite && !this.tree.isTrashed(n.id))
			.sort((a, b) => a.favorite! - b.favorite!)
	isFavorite = (id: string) => !!this.tree.get(id)?.favorite
	setFavorite(id: string, on: boolean) {
		this.tree.update(id, { favorite: on ? Date.now() : undefined })
	}
	/** Move to…: a page goes inside another (last, its row opened), or to the top level (null). False when the tree refuses (into itself or a page inside it). */
	moveInto(id: string, to: string | null): boolean {
		if (id === to || (to && this.path(to).some((n) => n.id === id))) return false
		if (!this.tree.move(id, to, {})) return false
		if (to) this.setOpen(to, true)
		return true
	}
	/** The workspace's databases: each a node of kind `database`, its rows and views in the vault. */
	readonly dbs = new Databases(
		() => (this.vault ? (op, ...args) => this.vault!.call(op, ...args) : null),
		() =>
			this.status === 'ready'
				? this.tree
						.all()
						.filter((n) => n.kind === 'database' && !this.tree.isTrashed(n.id))
						.map((n) => ({ id: n.id, name: n.title || 'Untitled', ...(typeof n.icon === 'string' && n.icon.startsWith('lucide:') && { icon: n.icon }) }))
				: [],
		redrawLinks,
		(db, row, before) => this.rowEdited(db, row, before),
		(db, what, row) => {
			const name = this.tree.get(db)?.title || 'Untitled'
			if (what === 'text') toaster.error(`Couldn’t open “${row ? this.title(rowKey(db, row)) : name}”`, { description: 'Its text couldn’t be read. Nothing in it has changed.', action: { label: 'Try Again', onClick: () => void (row && this.dbs.get(db).source.bodyLoaded(row)) } })
			else if (what === 'read') toaster.error(`Couldn’t open “${name}”`, { description: 'What’s in it hasn’t been changed. Until you reload, it looks empty, and changes to it aren’t saved.', action: { label: 'Reload', onClick: () => location.reload() }, duration: Infinity })
			else toaster.error(`Couldn’t save “${name}”`, { description: 'Your changes are here while this window is open, and are saved with the next one.' })
		},
		(db, row) => this.current === rowKey(db, row) || this.tabs.keys.includes(rowKey(db, row)),
	)
	isDatabase = (id: string) => this.tree.get(id)?.kind === 'database'
	/** A new database: a page of its own (inside `parent`, or at the top level), or an inline one of `parent`. */
	newDatabase(parent: string | null, init: { title?: string; inline?: boolean; kind?: ViewKind; seed?: DbSeed; icon?: NodeIcon } = {}): string {
		const id = newPageId()
		this.tree.create({ id, title: init.title ?? '', kind: 'database', ...(init.icon !== undefined && { icon: init.icon }), ...(init.inline && { inline: true }) }, { parent })
		this.dbs.get(id, init.seed, init.kind).source // opened now, so its seed is what's saved
		this.dbs.get(id).views.all // its first views are made
		if (parent && !init.inline) this.setOpen(parent, true)
		return id
	}
	/** A row to open in a database's page, asked for from a database block: the database opens in the tab's peek with the row's page showing. */
	rowAsk = $state<{ db: string; row: string } | null>(null)
	openRow(db: string, row: string) {
		this.rowAsk = { db, row }
		const group = this.tabs.layout.activeId
		if (this.peeks[group]?.id !== db) this.peeks[group] = { id: db, as: this.peekAs.current }
	}
	/** The sample databases: a page with an inline Tasks database and a linked view of Pokémon, and the Pokémon database inside it. */
	async addSamples() {
		const { tasksSeed, pokemonSeed } = await import('./samples')
		const made = await this.addSamplesInto(tasksSeed, pokemonSeed)
		await this.addProjects(made.tasks)
	}
	/**
	 * The Projects sample, beside a Tasks sample: a Projects database, a two-way relation between
	 * the two (a task's Project, a project's Tasks), rollups on Projects (how many tasks, and their
	 * due dates) and a formula on Tasks (Urgent: high priority and not done).
	 */
	async addProjects(tasks: string) {
		const { projectsSeed, TASK_PROJECTS } = await import('./samples')
		const { dbKind, refTo, rollupFormula } = await import('./db-source.svelte')
		const projects = this.newDatabase(this.tree.get(tasks)?.parent ?? null, { title: 'Projects', icon: 'lucide:folder-kanban', seed: projectsSeed() })
		const [t, p] = [this.dbs.get(tasks), this.dbs.get(projects)]
		await Promise.all([t.ready, p.ready])
		const project = t.source.addField('ref', 'Project', undefined, { kind: 'relation', many: true, refKinds: [dbKind(projects)], icon: 'lucide:folder-kanban' })
		t.source.write(
			Object.entries(TASK_PROJECTS).filter(([row]) => t.source.rows.includes(row)).map(([row, to]) => ({ row, field: project, value: [refTo(projects, to)] })),
			'Link tasks to projects',
		)
		t.source.setReverse(project, { name: 'Tasks' })
		const back = t.source.fields.find((f) => f.id === project)?.reverse?.id ?? ''
		const count = p.source.addField('text', 'Task count', undefined, { kind: 'rollup', readOnly: true, formula: '', computed: 'Worked out from a relation’s rows.' })
		p.source.setFormula(count, rollupFormula({ via: back, prop: 'name', fn: 'count' }))
		const due = p.source.addField('text', 'Due dates', undefined, { kind: 'rollup', readOnly: true, formula: '', computed: 'Worked out from a relation’s rows.' })
		p.source.setFormula(due, rollupFormula({ via: back, prop: 'due', fn: 'show' }))
		if (['priority', 'status'].every((id) => t.source.fields.some((f) => f.id === id))) {
			const urgent = t.source.addField('text', 'Urgent', undefined, { kind: 'formula', readOnly: true, formula: '', icon: 'lucide:sigma' })
			t.source.setFormula(urgent, '{{ref:priority}} == "High" and {{ref:status}} != "Done"')
		}
		return projects
	}
	private async addSamplesInto(tasksSeed: () => DbSeed, pokemonSeed: () => Promise<DbSeed>) {
		const page = this.make(null, { title: 'Sample Databases', icon: '🗃️' })
		const tasks = this.newDatabase(page, { title: 'Tasks', inline: true, seed: tasksSeed() })
		const pokemon = this.newDatabase(page, { title: 'Pokémon', icon: '⚡', seed: await pokemonSeed() })
		const block = (db: string, title: string, only?: number) => {
			const views = this.dbs.get(db).views.all.slice(0, only)
			return { type: 'database', attrs: { database: db, title, default: views[0]?.id ?? '', pending: '' }, content: views.map((v) => ({ type: 'database_tab', attrs: { view: v.id, name: v.name } })) }
		}
		const text = (t: string) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })
		const h = (t: string) => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: t }] })
		this.setDoc(page, {
			type: 'doc',
			content: [
				text('Two databases to try. Tasks is an inline database: it lives in this page. Pokémon is a database of its own, in the sidebar under this page; the block below is a linked view of it.'),
				h('Tasks'),
				block(tasks, 'Tasks'),
				h('Pokémon'),
				text('The first 151, from PokéAPI. Each row is a page with its sprite as its icon and its artwork as its cover.'),
				block(pokemon, 'Pokémon', 1),
			],
		}, 'samples')
		this.go(page)
		return { page, tasks, pokemon }
	}
	/** Focus Mode, from a note's bar: the app's command. Set by the app. */
	askFocus: () => void = () => {}
	/** Move to… for a page: the app shows its picker (the command bar's page list). Set by the app. */
	askMove: (id: string) => void = () => {}
	/** When a page was made and last changed (ms). */
	times = (id: string) => {
		const n = this.tree.get(id)
		return { created: n?.created, modified: this.stamps[id] ?? n?.modified }
	}

	/**
	 * Each page's own Font Size, Font Style and Text Width (the kit's TextMenu), kept on the page in
	 * the vault, as Notion keeps a page's width and font. A page that sets none follows the app's.
	 * A database row's page keeps its own in this browser (the kit's pageText).
	 */
	readonly text: PageTextStore = {
		of: (id) => (this.tree.has(id) ? pageTextValue(this.tree.get(id)!.text) : pageText.of(id)),
		text: (id) => (id && this.tree.has(id) ? pageTextOver(pageTextValue(this.tree.get(id)!.text)) : pageText.text(id)),
		set: (id, change) => {
			if (!this.tree.has(id)) return pageText.set(id, change)
			const next = withPageText(pageTextValue(this.tree.get(id)!.text), change)
			this.tree.update(id, { text: Object.keys(next).length ? next : undefined })
		},
	}

	/** New Tab: the workspace's first page in a new tab, as a browser's new tab opens its home page. */
	newTab() {
		const home = this.home()
		if (!home) return
		this.tabs.layout.open(home, this.tabs.has ? 'new' : 'here')
		this.visit(home)
	}
	/** The page a new tab opens: the first one in the sidebar. */
	private home = () => (this.notes ? null : (this.tree.children(null)[0]?.id ?? null))
	private live = (id: string): boolean => {
		const r = rowOf(id)
		if (!r) return this.tree.has(id) && !this.tree.isTrashed(id) && !this.listed(id)
		if (!this.isDatabase(r.db) || this.tree.isTrashed(r.db)) return false
		// A row of a database still being read counts: its page says so if it turns out to be gone.
		const db = this.dbs.get(r.db)
		return !db.loaded || hasRow(db.source, r.row)
	}

	/** Moves a database row (a note) to the Trash, its page with it; the toast's Undo puts it back, and opens it again if it was open. */
	removeRow(db: string, row: string) {
		const { source } = this.dbs.get(db)
		const key = rowKey(db, row)
		const title = this.title(key)
		const open = this.current === key
		source.removeRows([row])
		this.prune()
		toaster.success(`Moved “${title}” to the Trash`, { action: { label: 'Undo', undo: true, onClick: () => void this.restoreRow(db, row).then(() => open && this.go(key)) } })
	}
	/** Moves notes to the Trash together, with one Undo for them all. */
	trashNotes(keys: string[]) {
		const all = keys.map((k) => rowOf(k)).filter((r) => r !== null)
		if (all.length === 1) return this.removeRow(all[0]!.db, all[0]!.row)
		for (const r of all) this.dbs.get(r.db).source.removeRows([r.row])
		this.prune()
		toaster.success(`Moved ${all.length} notes to the Trash`, { action: { label: 'Undo', undo: true, onClick: () => void Promise.all(all.map((r) => this.restoreRow(r.db, r.row))) } })
	}
	/** A copy of a row right after it, with its values and its page, as the view's own Duplicate makes one. Opens it unless told not to. */
	async duplicateRow(key: string, open = true): Promise<string | null> {
		const at = rowOf(key)
		if (!at) return null
		const db = this.dbs.get(at.db)
		await db.ready
		const { source } = db
		if (!hasRow(source, at.row)) return null
		const body = await source.readText(at.row)
		const row = source.addRow(source.rows.indexOf(at.row) + 1)
		if (!row) return null
		const edits = source.fields.flatMap((f) => {
			const c = source.cell(at.row, f.id)
			return f.auto || c.origin !== 'typed' ? [] : [{ row, field: f.id, value: c.value }]
		})
		source.write(edits, 'Duplicate')
		if (body) source.setBody(row, structuredClone(body))
		const copy = rowKey(at.db, row)
		if (open) this.go(copy)
		return copy
	}
	/** The folders notes can move to: every one but the one they're all in. */
	movesOf = (keys: string[]): MoveTo[] =>
		this.folders()
			.filter((f) => keys.some((k) => rowOf(k)?.db !== f.id))
			.map((f) => ({ id: f.id, label: this.folderPath(f.id), icon: this.iconOf(f), run: () => keys.forEach((k) => void this.moveNote(k, f.id)) }))
	/** Deletes a row for good, saying nothing: a new note left with nothing in it. */
	async discardRow(db: string, row: string) {
		this.dbs.get(db).source.removeRows([row])
		this.prune()
		await this.purgeRow(db, row)
	}
	/** The rows in the Trash, newest first (page-store's `trashRecords`). */
	trashedRows = () => this.dbs.trashed()
	restoreRow = (db: string, row: string) => this.dbs.restore(db, row)
	/** Deletes a trashed row for good, with its page and versions. */
	purgeRow = (db: string, row: string) => this.dbs.purge(db, row)
	/** A database row's page, opened as the tab's own page (⌘-click, Open in New Tab, Open as full page). */
	goRow(db: string, row: string, how: { newTab?: boolean; background?: boolean } = {}) {
		this.go(rowKey(db, row), how)
	}
	/** Closes the tabs of pages that are gone or in the trash; with none left, `to` (or the first page) opens. */
	private prune(to: string | null = null) {
		for (const k of new Set(this.tabs.keys)) if (!this.live(k)) this.tabs.forget(k)
		for (const [g, p] of Object.entries(this.peeks)) if (!this.live(p.id) || !this.tabs.layout.groupOf(g)) delete this.peeks[g]
		if (!this.tabs.has) {
			const next = to && this.live(to) ? to : this.home()
			if (next) this.tabs.show(next)
		}
	}

	isOpen = (id: string) => this.saved.current.open.includes(id)
	setOpen(id: string, on: boolean) {
		const all = this.saved.current.open
		const at = all.indexOf(id)
		if (on && at < 0) all.push(id)
		else if (!on && at >= 0) all.splice(at, 1)
	}
}

setRelationEditor(RelationPicker)
setFormulaCell(FormulaCell)
if (isNativeApp()) setKeepChars(5_000_000)

export const blockTree = new BlockTree()
