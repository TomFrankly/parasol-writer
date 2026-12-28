/**
 * What an app gives a database view block (`databaseBlocks(host)`): its databases, a handle on
 * one (its rows, its saved views and how to make and delete them), and where a row's page opens.
 * Every read goes through the app's own sources, so a block shows only what the person may see;
 * a database they can't open is `'no-access'`, and the block says so in a quiet line.
 */
import type { DataSource } from '../core/model'
import type { ViewConfig, ViewKind } from '../core/view'
import type { BlockTabsDb } from './block-views.svelte'
import type { ToasterStore } from '@parasolui/ui/toast'
import type { Snippet } from 'svelte'
import type { DeleteWords, FieldMenuItem, FormulaEditorFor } from '../view-model.svelte'
import type { Field } from '../core/model'
import type { ActionRegistry } from '@parasolui/ui/actions'
import type { Within } from '@parasolui/ui/context-menu'
import type { PastedDatabase } from '@parasolui/editor'
import type { ViewClip } from '../view-clipboard'

/** One block, as its menu's actions see it (the app's target while the menu checks and runs). */
export type DatabaseBlockRef = {
	/** The database's id; '' while the block still asks which. */
	database: string
	blockId: string
	/** The tab showing now, if any. */
	view?: ViewConfig
	/** The block's tabs (view ids, in order) and its default. */
	tabs: string[]
	default: string
	/** The page can't change. */
	readOnly: boolean
	/** A linked view: its database lives elsewhere (`DatabaseBlockHost.linked`), not inside this page. */
	linked: boolean
	/** Takes the block out of the page (the database and its views stay). */
	remove(): void
	/** Makes a tab the one the block opens on, for everyone. */
	setDefault(view: string): void
	/** Selects the block in the page. */
	select(): void
}

/** A block's right-click menu (and its ⋯ button): rows from the app's action registry. */
export type DatabaseBlockMenu = {
	actions: ActionRegistry
	/** The action ids, in order ('-' a separator). */
	ids(block: DatabaseBlockRef): readonly string[]
	danger?: readonly string[]
	/** Puts the block in place as the app's target while a row checks, names and runs. */
	within(block: DatabaseBlockRef): Within
}

export type DatabaseInfo = { id: string; name: string; icon?: string | null }

export type DatabaseHandle = BlockTabsDb & {
	name: string
	icon?: string | null
	/** Its rows: null while they're on their way (the view draws its skeleton). */
	source: DataSource | null
	/** ViewHost's own extras for this database (its formula editor, its column menu items). */
	fieldMenu?: (field: Field) => FieldMenuItem[]
	formulaEditor?: Snippet<[FormulaEditorFor]>
	/** The app's words for deleting rows, where they go to a Trash (ViewHost's `deleteWords`). */
	deleteWords?: DeleteWords
}

export type DatabaseBlockHost = {
	/** The databases this person can open, for the picker. */
	databases(): DatabaseInfo[]
	/** One database: its handle, `'no-access'` when this person can't open it (or it's gone), null while the workspace is still loading. */
	database(id: string): DatabaseHandle | 'no-access' | null
	/** A new database with one view of this layout (the picker's New database); resolves with its id. Left out: no New database. */
	createDatabase?(name: string, kind: ViewKind): Promise<string>
	/** A row of the block's view was opened: show its page (the app's own way, as from the database's full view). */
	openRow?(database: string, view: ViewConfig, row: string): void
	/** Where a delete's Undo shows. */
	toaster?: ToasterStore
	/** Where the tab a person picked in a block is kept (localStorage key); default `parasol:database-tab:<block id>`. */
	tabKey?(blockId: string): string
	/** Whether this person can make databases and views (the picker's New database, a block's +). */
	canCreate?(): boolean
	/** The block's menu (right-click on its name, or its ⋯ button). Left out: no menu. */
	menu?: DatabaseBlockMenu
	/**
	 * Whether a block of this database is a linked view, showing a database that lives elsewhere
	 * (not one inside this page, as an inline database is). A linked view's name is its source link,
	 * ↗ and the database's name, which opens the database (`openDatabase`). Left out: none is.
	 */
	linked?(database: string): boolean
	/** Opens a database (a linked view's source link): `e` is the click, for ⌘-click's new tab and a middle-click's tab behind. */
	openDatabase?(database: string, e?: MouseEvent): void
	/** A database's address, for the source link's own (hover, Copy link). */
	databaseHref?(database: string): string | null
	/**
	 * A view pasted into the page (Copy link to view, view-clipboard.ts): the block to make, a
	 * linked view of the same database with a copy of the view as its tab, or null to paste the link
	 * (another workspace, a database that's gone or this person can't open: the app says why).
	 */
	pasteView?(clip: ViewClip): PastedDatabase | null
}
