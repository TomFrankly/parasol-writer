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
import type { Picture } from '@parasolui/ui/picture'
import type { CoverHeight } from '@parasolui/ui/cover'
import { pagesService, type NodeIcon, type PagesService, type TreeNode } from '@parasolui/tree'
import { ReactiveTree } from '@parasolui/tree/svelte'
import { ContentTabs, keepTabs, keptTabs } from '@parasolui/ui/tab-strip'
import { workspaceKey, workspaces } from '../workspace/workspaces.svelte'
import { isNotes, setBlockVault, vaultFile } from '../workspace/roots'
import { blocksOf, type PageHit, type PageVersion, type StoredPage } from './page-store'
import { firstPages } from './first-pages'
import { firstFolder, folderSeed } from './notes'
import { Databases, type DbSeed } from './databases.svelte'
import { setFormulaCell, setRelationEditor } from './db-source.svelte'
import FormulaCell from '../../panes/blocks/FormulaCell.svelte'
import RelationPicker from '../../panes/blocks/RelationPicker.svelte'
import { hasRow, primaryField, type ViewKind } from '@parasolui/views/core'
import { pageText, pageTextOver, pageTextValue, withPageText, type PageText, type PageTextStore } from '@parasolui/ui/writing'
import { toaster } from '../../toaster'
import { deliver } from '../export/export'
import { sent } from '../export/transfer'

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

const TABS = workspaceKey('parasol-writer:page-tabs')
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
		return id && blockTree.status === 'ready' && blockTree.tree.has(id) ? id : null
	}
	window.addEventListener(
		'click',
		(e) => {
			if (e.shiftKey || e.altKey === (e.metaKey || e.ctrlKey)) return
			const id = linked(e)
			if (!id) return
			e.preventDefault()
			if (e.altKey) blockTree.openPeek(id)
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
		try {
			const { openVault } = await import('../fs/sqlite-vault')
			this.vault = await openVault(vaultFile(workspaces.current), () => void this.reload(), 'blocks')
			setBlockVault(this.vault)
			void navigator.storage?.persist?.().catch(() => {})
			this.notes = (await this.vault.call<string>('shape', isNotes() ? 'notes' : 'tree')) === 'notes'
			let pages = await this.vault.call<StoredPage[]>('pages')
			if (!pages.length && !this.notes) pages = await this.plant()
			this.tree.load(pages as PageNode[])
			this.tree.subscribe((e) => {
				if (e.type === 'load') return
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
			if (this.notes && !pages.length) this.plantNotes()
			this.prune()
			if (!this.tabs.has) {
				const last = this.saved.current.last
				const first = last && this.live(last) ? last : this.home()
				if (first) this.tabs.show(first)
			}
			this.status = 'ready'
		} catch (e) {
			this.error = e instanceof Error ? e.message : String(e)
			this.status = 'failed'
		}
	}

	/** A Notes workspace: folders of notes, no pages inside pages. Set when the vault opens. */
	notes = $state(false)
	/** A new Notes workspace: All Notes, and a first folder with a welcome note. */
	private plantNotes() {
		this.tree.create({ id: newPageId(), title: 'All Notes', kind: 'all-notes', icon: 'lucide:files' }, { parent: null })
		const id = newPageId()
		this.tree.create({ id, title: 'Notes', kind: 'database', folder: true }, { parent: null })
		this.dbs.get(id, firstFolder(), 'list').views.all
		this.shown.current = id
		this.tabs.show(rowKey(id, 'welcome'))
	}
	/** What a Notes workspace's list pane shows: a folder, or All Notes. Kept on this device. */
	private readonly shown = persisted<string>(workspaceKey('parasol-writer:notes-shown'), '')
	/** In a Notes workspace a folder (and All Notes) is shown by the list pane, never as a tab's page. */
	private listed = (id: string) => this.notes && (this.tree.get(id)?.kind === 'all-notes' || !!this.tree.get(id)?.folder)
	listShown = (): string | null => {
		if (!this.notes || this.status !== 'ready') return null
		const s = this.shown.current
		return s && this.listed(s) && !this.tree.isTrashed(s) ? s : (this.allNotes() ?? this.folders()[0]?.id ?? null)
	}
	/** The notes list pane, open or closed (the pane's own toggle, kept on this device). */
	readonly listOpen = persisted<boolean>(workspaceKey('parasol-writer:notes-list-open'), true)
	/** The folders of a Notes workspace, as the sidebar lists them. */
	folders = (): PageNode[] => this.tree.children(null).filter((n) => n.kind === 'database' && n.folder)
	/** All Notes' page (a Notes workspace has one). */
	allNotes = (): string | null => this.tree.children(null).find((n) => n.kind === 'all-notes')?.id ?? null
	newFolder(title = 'Untitled Folder'): string {
		const id = newPageId()
		this.tree.create({ id, title, kind: 'database', folder: true }, { parent: null })
		this.dbs.get(id, folderSeed(), 'list').views.all
		return id
	}
	/** The Tasks database (Status, Due, Priority, a board and a calendar), for a Notes workspace's + beside Databases. */
	async newTasks() {
		const { tasksSeed } = await import('./samples')
		this.go(this.newDatabase(null, { title: 'Tasks', icon: '✅', seed: tasksSeed() }))
	}
	/** The folder whose page should add a note and open it beside its list (New Note). */
	noteAsk = $state<string | null>(null)
	/** New Note: in the folder the list pane shows (the first folder, from All Notes); the pane's view adds it and it opens. */
	newNote(): void {
		const shown = this.listShown()
		const folder = (shown && this.tree.get(shown)?.folder ? shown : null) ?? this.folders()[0]?.id ?? this.newFolder('Notes')
		this.shown.current = folder
		this.listOpen.current = true
		this.noteAsk = folder
	}

	/** The first pages of a new Block Tree: a welcome page with one page inside it. */
	private async plant(): Promise<StoredPage[]> {
		const { pages, docs } = firstPages(newPageId)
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

	/** A write to the vault, after the ones before it. A failure is said once, not thrown. */
	private write(op: string, ...args: unknown[]) {
		const vault = this.vault
		if (!vault) return Promise.resolve()
		this.writing = this.writing.then(() => vault.call(op, ...args)).catch((e) => console.error('Block Tree: a save failed', e))
		return this.writing
	}

	/** Every write so far is in the vault. */
	flush = () => this.writing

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
	/** Goes up when a version is kept, named or deleted: the Page History tab reads again. */
	versionsRev = $state(0)
	/** A page's earlier versions, newest first. */
	versions = async (id: string): Promise<PageVersion[]> => (this.vault ? (await this.flush(), this.vault.call<PageVersion[]>('versions', id)) : [])
	version = async (id: string, at: number): Promise<unknown> => this.vault?.call('version', id, at) ?? null
	/** Save Snapshot: the page as it is now, kept until it's deleted, with a name if given. */
	async snapshot(id: string, label = '') {
		const doc = await this.doc(id)
		if (!doc) return
		await this.write('saveVersion', id, Date.now(), doc, this.title(id), label.trim())
		this.versionsRev++
	}
	/** Restores a version: the page as it is now is kept as a version first, so the restore can be taken back. */
	async restoreVersion(id: string, at: number) {
		const [doc, now] = [await this.version(id, at), await this.doc(id)]
		if (!doc) return
		if (now) await this.write('saveVersion', id, Date.now(), now, this.title(id))
		this.versioned[id] = Date.now()
		this.docs.delete(id) // no second copy of the text just kept
		this.setDoc(id, doc, 'history')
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

	/** Pages whose text has the words in it (titles are searched by the tree). */
	search = async (query: string): Promise<PageHit[]> => (this.vault ? this.vault.call<PageHit[]>('search', query) : [])

	rename(id: string, title: string) {
		this.tree.rename(id, title)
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
		if (id && this.listed(id) && !this.tree.isTrashed(id)) {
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

	/** Deletes a database row (its page too); the toast's Undo puts it back. */
	removeRow(db: string, row: string) {
		const { source } = this.dbs.get(db)
		const title = this.title(rowKey(db, row))
		source.removeRows([row])
		this.prune()
		toaster.success(`Deleted “${title}”`, { action: { label: 'Undo', undo: true, onClick: () => source.undo() } })
	}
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

export const blockTree = new BlockTree()
