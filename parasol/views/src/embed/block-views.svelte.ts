/**
 * A database view block's tabs as SavedViews (what ViewHost's tab strip takes): the block's tabs,
 * each a real saved view of its database, in the block's order.
 *
 * - Picking a tab is local: it's kept for this person and this block (localStorage), never written
 *   to the page. Until they pick one, the block's default tab shows.
 * - + makes a new view of the database (the app's `makeView` saves it for everyone) and adds its
 *   tab to the block: one child node, so two people adding at once both keep theirs.
 * - Duplicate makes a copy of the view, its tab after the original's. Duplicate as does the same in
 *   another layout, named after it (when the database has `duplicateViewAs`).
 * - Delete deletes the view from the database (as deleting a tab of a Notion linked view does) and
 *   takes its tab out of the block; Undo on its toast brings both back when the database has
 *   `restoreView`. Deleting the block itself leaves every view alone.
 * - The view's menu has Set as default (the block's stored default changes only this way), and Copy
 *   link to view when the database has `copyLink` (a paste into another page makes a linked view
 *   with a copy of that view), for readers too.
 * - A tab whose view is gone (deleted elsewhere) isn't shown.
 *
 * A page that can't change shows the tabs and lets you pick one, and nothing else.
 */
import type { ViewConfig, ViewKind } from '../core/view'
import type { SavedViewItem, SavedViews } from '../saved-views'
import type { DatabaseTab } from '@parasolui/editor'

/** What the tabs read of the block (its node view's props). */
export type BlockTabsOf = {
	tabs: DatabaseTab[]
	default: string
	blockId: string
	readOnly: boolean
	addTab(tab: DatabaseTab, after?: string): void
	removeTab(view: string): void
	setDefault(view: string): void
}

/** What the tabs need of the database (the app's handle on it). */
export type BlockTabsDb = {
	/** Every saved view the database has. */
	views: ViewConfig[]
	/** Makes a view of this layout and saves it; returns its id. */
	makeView(kind: ViewKind): string
	/** Makes a copy of a view and saves it; returns its id. */
	duplicateView(view: ViewConfig): string
	/** Makes a copy of a view in another layout (view-names `copyAs`) and saves it; returns its id. Leave it out and Duplicate as isn't offered. */
	duplicateViewAs?(view: ViewConfig, kind: ViewKind): string
	/** Deletes a view. */
	deleteView(id: string): void
	/** Puts a deleted view back in the database, with the same id: Undo after Delete. Left out: the toast has no Undo. */
	restoreView?(view: ViewConfig): void
	/** Whether this person can change the database's views. */
	canEdit: boolean
	/** Copy link to view (view-clipboard.ts): the view's link, with the view for a paste into a page. Left out: not offered. */
	copyLink?(view: ViewConfig): void
}

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export class BlockViews implements SavedViews {
	#picked = $state<string | null>(null)
	/** The last tab deleted, if it was the block's default: Undo makes it that again. */
	#wasDefault: string | null = null
	constructor(
		readonly block: () => BlockTabsOf,
		readonly db: () => BlockTabsDb | null,
		readonly key: () => string,
		readonly storage: StorageLike | undefined = globalThis.localStorage,
	) {
		try {
			this.#picked = storage?.getItem(key()) ?? null
		} catch {
			this.#picked = null
		}
	}

	/** The block's tabs whose views the database has, in the block's order. */
	get all(): ViewConfig[] {
		const views = this.db()?.views ?? []
		const byId = new Map(views.map((v) => [v.id, v]))
		return this.block()
			.tabs.map((t) => byId.get(t.view))
			.filter((v): v is ViewConfig => !!v)
	}

	/** The tab shown: the one this person picked here, else the block's default, else the first. */
	get current(): string {
		const ids = this.all.map((v) => v.id)
		if (this.#picked && ids.includes(this.#picked)) return this.#picked
		const d = this.block().default
		return ids.includes(d) ? d : (ids[0] ?? '')
	}

	get view(): ViewConfig | undefined {
		const cur = this.current
		return this.all.find((v) => v.id === cur)
	}

	get #canEdit() {
		return !this.block().readOnly && !!this.db()?.canEdit
	}

	select = (id: string) => {
		this.#picked = id
		try {
			this.storage?.setItem(this.key(), id)
		} catch {
			// Storage off: the default tab shows next time.
		}
	}

	get add() {
		if (!this.#canEdit) return undefined
		return (kind: ViewKind) => {
			const db = this.db()!
			const id = db.makeView(kind)
			const made = db.views.find((v) => v.id === id)
			this.block().addTab({ view: id, name: made?.name ?? '' })
			this.select(id)
		}
	}

	get duplicate() {
		if (!this.#canEdit) return undefined
		return (view: ViewConfig) => {
			const db = this.db()!
			const id = db.duplicateView(view)
			const made = db.views.find((v) => v.id === id)
			this.block().addTab({ view: id, name: made?.name ?? '' }, view.id)
			this.select(id)
		}
	}

	get duplicateAs() {
		if (!this.#canEdit || !this.db()?.duplicateViewAs) return undefined
		return (view: ViewConfig, kind: ViewKind) => {
			const db = this.db()!
			const id = db.duplicateViewAs!(view, kind)
			const made = db.views.find((v) => v.id === id)
			this.block().addTab({ view: id, name: made?.name ?? '' }, view.id)
			this.select(id)
		}
	}

	get remove() {
		if (!this.#canEdit) return undefined
		return (view: ViewConfig) => {
			if (this.all.length < 2) return
			const at = this.all.findIndex((v) => v.id === view.id)
			const next = this.all[at > 0 ? at - 1 : 1]
			this.#wasDefault = this.block().default === view.id ? view.id : null
			this.block().removeTab(view.id)
			this.db()!.deleteView(view.id)
			if (this.current === view.id && next) this.select(next.id)
		}
	}

	get restore() {
		if (!this.#canEdit || !this.db()?.restoreView) return undefined
		return (view: ViewConfig, at: number) => {
			const block = this.block()
			// After the tab it followed; the first one goes in last, since a block adds a tab after another.
			const before = this.all[at - 1]?.id
			this.db()!.restoreView!(view)
			if (!block.tabs.some((t) => t.view === view.id)) block.addTab({ view: view.id, name: view.name }, before)
			if (this.#wasDefault === view.id) block.setDefault(view.id)
			this.select(view.id)
		}
	}

	get copyLink() {
		const db = this.db()
		if (!db?.copyLink) return undefined
		return (view: ViewConfig) => db.copyLink!(view)
	}

	get menu() {
		if (this.block().readOnly) return undefined
		return (view: ViewConfig): SavedViewItem[] => {
			const isDefault = this.block().default === view.id
			return [{ id: 'set-default', label: isDefault ? 'Default view' : 'Set as default', icon: 'lucide:star', disabled: isDefault, run: () => this.block().setDefault(view.id) }]
		}
	}
}
