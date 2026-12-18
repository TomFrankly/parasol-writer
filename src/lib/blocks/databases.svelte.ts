/**
 * A Block Tree's databases. A database is a node of the tree (kind `database`), so it has a place,
 * a name and an icon as a page does. Its rows, properties and each row's page are the kit's
 * MemorySource, kept whole in the vault (`db:<id>`, the kit's persistSource), and its saved views
 * are the kit's persistedViews (`views:<id>`). Each is opened the first time it's shown.
 *
 * An inline database lives inside one page (made from that page's `/` menu) and is shown by a
 * database block there. Any other is a page of its own; a block that shows it is a linked view.
 */
import { MemorySource, persistSource, persistedViews, type MemoryRow, type PersistedViews } from '@parasolui/views'
import { makeView, type Field, type ViewConfig, type ViewKind } from '@parasolui/views/core'
import { workspaceKey } from '../workspace/workspaces.svelte'

/** One open database. `loaded` turns true once what the vault kept is in the source. */
export class Db {
	loaded = $state(false)
	constructor(
		readonly id: string,
		readonly source: MemorySource,
		readonly views: PersistedViews,
		ready: Promise<void>,
		/** Writes the rows and properties to the vault now (they're otherwise saved a moment after a change). */
		readonly save: () => Promise<void> | void = () => {},
	) {
		void ready.then(() => (this.loaded = true))
	}
}
/** What a new database starts with; left out, a Name, Tags and the page's icon and cover. */
export type DbSeed = { fields: Field[]; rows: MemoryRow[]; bodies?: Record<string, unknown>; views?: (fields: Field[]) => ViewConfig[] }

export const PAGE_FIELDS: Field[] = [
	{ id: 'icon', name: 'Icon', type: 'text', pageIcon: true },
	{ id: 'cover', name: 'Cover', type: 'image', pageCover: true, readOnly: true },
]
const NEW_FIELDS = (): Field[] => [{ id: 'name', name: 'Name', type: 'text', primary: true }, { id: 'tags', name: 'Tags', type: 'multi', icon: 'lucide:tag', options: [] }, ...PAGE_FIELDS]

const VIEW_NAMES: Record<ViewKind, string> = { table: 'Table', board: 'Board', list: 'List', gallery: 'Gallery', calendar: 'Calendar', graph: 'Graph' }

type Call = <T = unknown>(op: string, ...args: unknown[]) => Promise<T>

export class Databases {
	#open = new Map<string, Db>()
	/** Goes up as databases open or are forgotten, so what reads `get` reads again. */
	#rev = $state(0)
	constructor(private call: () => Call | null) {}

	/** The database, opened if it isn't yet. `seed` is what a new one starts with (else its first view is of `kind`). */
	get(id: string, seed?: DbSeed, kind: ViewKind = 'table'): Db {
		void this.#rev
		const have = this.#open.get(id)
		if (have) return have
		const call = this.call()
		const store = call ? { load: (key: string) => call('kept', key), save: (key: string, saved: unknown) => call<void>('keep', key, saved) } : undefined
		const kept = persistSource(new MemorySource(seed?.fields ?? NEW_FIELDS(), seed?.rows ?? []), {
			key: `db:${id}`,
			...(store ? { store } : { storage: null }),
			onError: (e) => console.error('Block Tree: a database didn’t save', e),
		})
		const { source, ready } = kept
		// A new database's seed is saved once the vault has answered (nothing kept yet).
		if (seed) void ready.then(() => kept.save())
		if (seed?.bodies) for (const [row, doc] of Object.entries(seed.bodies)) source.setBody(row, doc)
		const views = persistedViews(
			workspaceKey(`parasol-writer:db-views:${id}`),
			() => source.fields,
			() => seed?.views?.(source.fields) ?? [makeView(source.fields, { name: VIEW_NAMES[kind], kind })],
			call ? { store: { load: () => call<ViewConfig[] | null>('kept', `views:${id}`), save: (all) => call<void>('keep', `views:${id}`, all) } } : {},
		)
		const db = new Db(id, source, views, ready, () => kept.save())
		// A reader that opened it (a derived) doesn't depend on state made while it ran, so it's told this way.
		void ready.then(() => this.#rev++)
		this.#open.set(id, db)
		return db
	}
	/** Copies a database's rows, properties, row pages and views to another id (Duplicate). */
	async copy(from: string, to: string) {
		const call = this.call()
		if (!call) return
		const open = this.#open.get(from)
		if (open?.loaded) {
			open.save()
			// The save is handed to the vault a moment later; the vault answers in the order it was asked.
			await new Promise((r) => setTimeout(r, 30))
		}
		await call('keep', `db:${to}`, await call('kept', `db:${from}`))
		await call('keep', `views:${to}`, open?.loaded ? $state.snapshot(open.views.saved) : await call('kept', `views:${from}`))
	}
	/** Forgets what's open (the vault changed in another tab). */
	clear() {
		this.#open.clear()
		this.#rev++
	}
	/** Deletes a database's rows and views from the vault (Delete Forever). */
	drop(id: string) {
		this.#open.delete(id)
		const call = this.call()
		void call?.('keep', `db:${id}`, null)
		void call?.('keep', `views:${id}`, null)
	}
}
