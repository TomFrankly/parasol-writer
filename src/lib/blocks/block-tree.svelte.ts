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
import { workspaceKey, workspaces } from '../workspace/workspaces.svelte'
import { setBlockVault, vaultFile } from '../workspace/roots'
import { blocksOf, type PageHit, type StoredPage } from './page-store'
import { firstPages } from './first-pages'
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
}

type Vault = Awaited<ReturnType<typeof import('../fs/sqlite-vault').openVault>>

const newPageId = () => crypto.randomUUID()

export type PeekAs = 'side' | 'center'

/** Whether the click being handled had ⌥ (Alt) held: the editor tells its pages service only which page, not how. */
let lastAlt = { alt: false, at: 0 }
if (typeof window !== 'undefined') {
	window.addEventListener('pointerdown', (e) => (lastAlt = { alt: e.altKey, at: e.timeStamp }), true)
	window.addEventListener('keydown', (e) => (lastAlt = { alt: false, at: e.timeStamp }), true)
	// The editor doesn't pass on every click on a page link (one it takes to focus itself or select the
	// block), so a ⌥-click on a page block or a page's `@` chip is taken here first.
	window.addEventListener(
		'click',
		(e) => {
			if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || blockTree.status !== 'ready') return
			const el = (e.target as Element | null)?.closest?.('.pm-doc [data-page], .pm-doc [data-mention^="page:"]')
			const id = el?.getAttribute('data-page') ?? el?.getAttribute('data-mention')?.slice('page:'.length)
			if (!id || !blockTree.tree.has(id)) return
			e.preventDefault()
			blockTree.openPeek(id)
		},
		true,
	)
}
const altClick = () => lastAlt.alt && performance.now() - lastAlt.at < 1500

class BlockTree {
	status = $state<'idle' | 'loading' | 'ready' | 'failed'>('idle')
	error = $state('')
	/** The open page; null when there's none (every page in the trash). */
	current = $state<string | null>(null)
	/** Goes up by one when another tab changed the open page's text: its editor starts over from the vault. */
	rev = $state(0)
	/** Pages whose rows are open in the sidebar, and the page open last: kept per workspace. */
	private saved = persisted<{ open: string[]; last: string | null }>(workspaceKey('parasol-writer:pages'), { open: [], last: null })

	private vault: Vault | null = null
	/** Page texts read so far, by page id. */
	private docs = new Map<string, unknown>()
	/** Writes from this tab: each one waits for the one before, so they land in order. */
	private writing: Promise<unknown> = Promise.resolve()

	readonly tree = new ReactiveTree<PageNode>([], { newId: newPageId })
	readonly service: PagesService = {
		...pagesService(this.tree, {
			// ⌥-click (Alt-click) a page link or chip: the page opens in a peek, as Notion's side peek.
			open: (id) => (altClick() ? this.openPeek(id) : this.go(id)),
			copyBody: (from, to) => (this.copyDoc(from, to), to),
		}),
		// A page made from the editor (`/page`) gets its body and opens its parent's row, as one from the sidebar.
		create: (parent, init = {}) => this.make(parent, init),
	}

	/** A page open beside the open one (side peek) or over it (center peek); null when none. */
	peek = $state<{ id: string; as: PeekAs } | null>(null)
	/** The peek ⌥-click opens: the one used last, for every workspace. */
	private peekAs = persisted<PeekAs>('parasol-writer:peek-as', 'side')

	readonly page = $derived(this.current ? (this.tree.get(this.current) ?? null) : null)

	/** Opens the workspace's vault, with a first page in it the first time. */
	async open() {
		if (this.status !== 'idle') return
		this.status = 'loading'
		try {
			const { openVault } = await import('../fs/sqlite-vault')
			this.vault = await openVault(vaultFile(workspaces.current), () => void this.reload(), 'blocks')
			setBlockVault(this.vault)
			void navigator.storage?.persist?.().catch(() => {})
			let pages = await this.vault.call<StoredPage[]>('pages')
			if (!pages.length) pages = await this.plant()
			this.tree.load(pages as PageNode[])
			this.tree.subscribe((e) => {
				if (e.type === 'load') return
				if (e.type === 'purge' || e.type === 'remove') return void this.write('drop', e.ids)
				this.write(
					'put',
					e.ids.flatMap((id) => (this.tree.has(id) ? [$state.snapshot(this.tree.get(id)!)] : [])),
				)
			})
			const last = this.saved.current.last
			this.current = last && this.tree.has(last) && !this.tree.isTrashed(last) ? last : (this.tree.children(null)[0]?.id ?? null)
			this.status = 'ready'
		} catch (e) {
			this.error = e instanceof Error ? e.message : String(e)
			this.status = 'failed'
		}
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
		this.docs.clear()
		if (document.visibilityState !== 'visible') this.rev++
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
	title = (id: string) => this.tree.get(id)?.title || 'Untitled'

	/** A page's text, read from the vault the first time it's asked for. */
	async doc(id: string): Promise<unknown> {
		if (this.docs.has(id)) return this.docs.get(id)
		const doc = (await this.vault?.call('doc', id)) ?? null
		this.docs.set(id, doc)
		return doc
	}
	setDoc(id: string, doc: unknown) {
		if (!this.tree.has(id)) return
		this.docs.set(id, doc)
		void this.write('setDoc', id, doc, blocksOf(doc))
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

	/** Moves a page to the trash (with the pages inside it); another page opens if it was the open one. The toast's Undo (or ⌘Z) puts it back. */
	trash(id: string) {
		const open = this.current !== null && (this.current === id || this.path(this.current).some((n) => n.id === id))
		const parent = this.tree.get(id)?.parent ?? null
		const title = this.title(id)
		if (!this.tree.trash(id)) return
		if (open) this.go(parent ?? this.tree.children(null)[0]?.id ?? null)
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
	openPeek(id: string, as: PeekAs = this.peekAs.current) {
		if (id === this.current) return this.closePeek()
		this.peekAs.current = as
		this.peek = { id, as }
	}
	closePeek() {
		this.peek = null
	}

	go(id: string | null) {
		if (this.peek && this.peek.id === id) this.peek = null
		this.current = id
		this.saved.current.last = id
		if (id) for (const n of this.path(id).slice(0, -1)) this.setOpen(n.id, true)
	}

	isOpen = (id: string) => this.saved.current.open.includes(id)
	setOpen(id: string, on: boolean) {
		const all = this.saved.current.open
		const at = all.indexOf(id)
		if (on && at < 0) all.push(id)
		else if (!on && at >= 0) all.splice(at, 1)
	}
}

export const blockTree = new BlockTree()
