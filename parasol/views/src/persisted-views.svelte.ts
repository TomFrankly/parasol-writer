/**
 * A source's saved views kept across visits: the SavedViews ViewHost's tabs take (design rule 100),
 * with `add`, `duplicate`, `duplicateAs` and `remove`, the current view, and every edit made in a view (columns,
 * sorts, filters, its layout) saved under `key` in localStorage. The sidebar lists the same `all`.
 *
 *   const views = persistedViews('artworks:views', () => source.fields, () => [
 *     makeView(source.fields, { name: 'All artworks' }),
 *     makeView(source.fields, { name: 'Favorites', filters: [{ id: 'f1', field: 'favorite', op: 'checked' }] }),
 *   ])
 *   <ViewHost {source} view={views.view} {views} />
 *
 * `starters` makes the first visit's views (and `reset()`'s). Storage that's off or full only means
 * the views last for this visit.
 *
 * Options (the fourth argument):
 *
 * - `drafts: true`: a change to what a view shows (filters, sorts, grouping, layout) is unsaved
 *   until Save, as in Notion's locked views and Linear (view-draft.ts). The toolbar says so with
 *   Reset and Save, and the view's menu offers Save as new view. Unsaved changes are kept in this
 *   browser across visits until they're saved or reset. Off by default: every change is the view's.
 * - `store`: where the views are kept besides this browser (an app's API, so every browser has the
 *   same views). `load()` is asked once; what it returns replaces the views here, keeping any
 *   unsaved changes to views it still has, and nothing (null or []) has it given the views here.
 *   After that every saved change goes to `save(all)`, a moment after the last one, with the views
 *   as saved (no unsaved changes, no current view: which view is open stays in this browser).
 *   Saves go one at a time, and only the newest views wait while one is under way, so an older save
 *   never lands after a newer one. A save that throws is tried again after 1s, 2s, 4s … (up
 *   to a minute), and at once on the next change. Until the store has the views, this browser notes
 *   that it has changes the store hasn't, so a reload before then keeps them (and sends them) rather
 *   than taking the store's older copy. `load` rejects only when the views can't be read (null when
 *   there are none yet): until this browser has had the store's views once, a visit in which it
 *   rejected sends the store nothing, so the starters never replace views it couldn't read. A store's views that match the ones here keep the view
 *   objects as they are, so a view on screen isn't drawn again.
 *
 * - `migrate` (with `version`): changes views kept before an app changed what its views should
 *   be (a new default row height, a renamed property), once, as they're read: `migrate(view)`
 *   changes the view in place or returns the one to keep. Views kept in this browser are migrated
 *   once per `version` (1 unless given; raise it for the next migration), and a view's saved copy
 *   with it when `drafts` is on. Views read from a `store` are migrated as they come in and sent
 *   back migrated, so `migrate` must leave a view it already changed as it is. Starters are never
 *   migrated: they're made as they should be.
 *
 *     persistedViews(key, () => source.fields, starters, {
 *       migrate: (v) => { if (v.kind === 'table') v.density = 'roomy' },
 *     })
 *
 * A typed search is never kept, here or in the store (savedCopy): a view opens with no search,
 * as in Notion and Google Sheets, even one kept with a search before this.
 */
import { persisted } from '@parasolui/ui/persisted'
import type { Field } from './core/model'
import { groupBy, makeView, newId, type ViewConfig, type ViewKind } from './core/view'
import { layoutOf } from './layouts'
import { copyAs, newViewName } from './view-names'
import { applyDraft, draftOf, sameDraft, savedCopy, type ViewDraft } from './view-draft'
import type { SavedViews } from './saved-views'

/** Where an app keeps a source's saved views besides the browser. */
export type ViewStore = {
	/** The saved views, or null when none have been kept yet. Rejects only when they can't be read. */
	load(): Promise<ViewConfig[] | null | undefined>
	/** Keeps the views as saved, in the sidebar's order. */
	save(all: ViewConfig[]): void | Promise<void>
}

export type PersistedViewsOptions = {
	/** Changes to what a view shows wait for Save (view-draft.ts). Off by default. */
	drafts?: boolean
	/** Where the views are kept besides this browser. */
	store?: ViewStore
	/** How long (ms) after the last change the store is sent the views. 500 unless given. */
	saveAfter?: number
	/**
	 * Changes a view kept before the app changed what its views should be, as it's read: in place,
	 * or returning the view to keep. Run once per `version` on the views kept in this browser, and
	 * on views read from a `store` (so it must leave a view it already changed as it is).
	 */
	migrate?: (view: ViewConfig) => ViewConfig | void
	/** Which migration the views kept in this browser have had: `migrate` runs on views kept with a lower one. 1 unless given. */
	version?: number
}

export type PersistedViews = SavedViews & {
	/** The current view's id. */
	current: string
	/** The current view: ViewHost's `view`. */
	readonly view: ViewConfig
	/** The views as last saved, without unsaved changes: what the store keeps. */
	readonly saved: ViewConfig[]
	/** False until the store has answered (always true without one). */
	readonly ready: boolean
	/** Back to the starters. */
	reset(): void
}

/** `unsent`: the views here have changes the store hasn't had yet. */
/** `shared`: the views here have been the store's: it answered with them, or took them. */
/** `version`: the `migrate` the views have had (PersistedViewsOptions.version). */
type Stored = { all: ViewConfig[]; current: string; saved?: Record<string, ViewDraft>; unsent?: boolean; shared?: boolean; version?: number }

const isView = (x: unknown): x is ViewConfig => !!x && typeof x === 'object' && typeof (x as ViewConfig).id === 'string' && typeof (x as ViewConfig).kind === 'string'
const readJSON = (key: string): unknown => {
	try {
		return JSON.parse(localStorage.getItem(key) ?? 'null')
	} catch {
		return null
	}
}
const isStored = (v: unknown): v is Stored => !!v && typeof v === 'object' && Array.isArray((v as Stored).all) && (v as Stored).all.length > 0 && (v as Stored).all.every(isView)

export function persistedViews(key: string, fields: () => Field[], starters: () => ViewConfig[], options: PersistedViewsOptions = {}): PersistedViews {
	const { drafts = false, store, saveAfter = 500, migrate, version = 1 } = options
	const first = (): Stored => {
		const all = starters()
		return { all, current: all[0]?.id ?? '' }
	}
	/** A view as `migrate` leaves it (its id kept, so the current view and saved copies still match). */
	const migrated = (v: ViewConfig): ViewConfig => {
		const out: ViewConfig = migrate!(v) || v
		return out.id === v.id ? out : { ...out, id: v.id }
	}
	// Whether views were kept here before (else the starters are used, made as they should be).
	const keptBefore = !!migrate && isStored(readJSON(key))
	const box = persisted<Stored>(key, first(), isStored)
	const state = box.current
	if (migrate && !keptBefore) state.version = version
	// Views kept with a search before searches stopped being kept open without it.
	for (const v of state.all) if (v.search) v.search = ''
	// Views kept before the app's last migration: migrated once, with their saved copies.
	if (migrate && (state.version ?? 0) < version) {
		const kept = state.saved
		state.all = state.all.map((v) => {
			const s = kept?.[v.id]
			if (s && kept) {
				// The saved copy is the view with its saved parts: migrated the same way.
				const copy = structuredClone($state.snapshot(v)) as ViewConfig
				applyDraft(copy, s)
				kept[v.id] = draftOf(migrated(copy))
			}
			return migrated(v)
		})
		state.version = version
	}
	let ready = $state(!store)

	/** The view's parts as they are now become how it's saved. */
	const mark = (v: ViewConfig) => {
		if (!drafts) return
		state.saved ??= {}
		state.saved[v.id] = draftOf(v)
	}
	// Every view has a saved draft to compare with: the starters', and views kept before drafts were on.
	if (drafts) {
		state.saved ??= {}
		for (const v of state.all) if (!state.saved[v.id]) mark(v)
		for (const id of Object.keys(state.saved)) if (!state.all.some((v) => v.id === id)) delete state.saved[id]
	} else delete state.saved

	const changed = (v: ViewConfig) => {
		const s = drafts ? state.saved?.[v.id] : undefined
		return !!s && !sameDraft(draftOf(v), s)
	}
	const revert = (v: ViewConfig) => {
		const s = state.saved?.[v.id]
		if (s) applyDraft(v, s)
	}
	const savedAll = () => state.all.map((v) => savedCopy(v, drafts ? state.saved?.[v.id] : undefined))

	if (store) {
		/** What the store has (as JSON): what it last took, or what it answered with. */
		let sent = ''
		let timer: ReturnType<typeof setTimeout> | undefined
		/** The newest views waiting to go while a save is under way (or waiting to retry). */
		let waiting: string | null = null
		let busy = false
		let tries = 0
		let retry: ReturnType<typeof setTimeout> | undefined
		/** The store couldn't be read, and the views here were never its own: it's sent nothing. */
		let unread = false
		const send = (json: string) => {
			waiting = json
			clearTimeout(retry)
			if (!busy) pump()
		}
		const pump = () => {
			const json = waiting
			if (json === null) return
			waiting = null
			if (json === sent) return
			busy = true
			Promise.resolve()
				.then(() => store.save(JSON.parse(json)))
				.then(
					() => {
						busy = false
						tries = 0
						sent = json
						state.shared = true
						if (waiting !== null) pump()
						// Everything here has reached the store (not a change still waiting its moment).
						else if (state.unsent && json === JSON.stringify(savedAll())) delete state.unsent
					},
					() => {
						busy = false
						// The newest views go next time; these only if nothing newer came meanwhile.
						waiting ??= json
						retry = setTimeout(pump, Math.min(60_000, 1000 * 2 ** tries++))
					},
				)
		}
		void Promise.resolve()
			.then(() => store.load())
			.then(
				(kept) => {
					const read = Array.isArray(kept) ? kept.filter(isView) : []
					if (read.length) state.shared = true
					const list = migrate ? read.map((v) => migrated(structuredClone(v))) : read
					// A store's view kept with a search (before searches stopped being kept) opens without it, and the store is
					// sent the views without it.
					const hadSearch = list.some((s) => s.search)
					// Nothing there, or changes made here that never reached it (a reload while a save
					// failed or was under way): the views here go to the store.
					if (!list.length || state.unsent) return send(JSON.stringify(savedAll()))
					// The same views as here: nothing to take, and the view objects stay as they are.
					const json = JSON.stringify(list)
					// What the store has: before `migrate`, so migrated views are sent back to it.
					const raw = migrate ? JSON.stringify(read) : json
					if (json === JSON.stringify(savedAll())) {
						sent = raw
						return
					}
					const next = list.map((s) => {
						if (s.search) s = { ...s, search: '' }
						const here = state.all.find((x) => x.id === s.id)
						// A view that's the same keeps its object (the view on screen isn't drawn again).
						if (here && JSON.stringify(savedCopy(here, drafts ? state.saved?.[here.id] : undefined)) === JSON.stringify(s)) return here
						const v = structuredClone(s)
						// An unsaved change made here stays, over the store's saved view.
						if (here && changed(here)) applyDraft(v, draftOf(here))
						return v
					})
					if (drafts) state.saved = Object.fromEntries(list.map((s) => [s.id, draftOf(s)]))
					state.all = next
					if (!next.some((v) => v.id === state.current)) state.current = next[0].id
					sent = hadSearch || raw !== json ? raw : JSON.stringify(savedAll())
				},
				() => {
					// The views here are used. Only a change made to them goes to the store, and only if they came from it.
					if (!state.shared) unread = true
					else if (!state.unsent) sent = JSON.stringify(savedAll())
				},
			)
			.finally(() => (ready = true))
		$effect.root(() => {
			$effect(() => {
				if (!ready || unread) return
				const json = JSON.stringify(savedAll())
				clearTimeout(timer)
				if (json === sent) return
				// Noted at once (in this browser), so a reload before the save keeps the change.
				state.unsent = true
				timer = setTimeout(() => send(json), saveAfter)
			})
		})
	}

	const copyOf = (v: ViewConfig): ViewConfig => ({ ...structuredClone($state.snapshot(v)), id: newId('view'), name: `${v.name} copy` })

	const views: PersistedViews = {
		get all() {
			return state.all
		},
		get current() {
			return state.current
		},
		set current(id: string) {
			state.current = id
		},
		get view() {
			return state.all.find((v) => v.id === state.current) ?? state.all[0]
		},
		get saved() {
			return savedAll()
		},
		get ready() {
			return ready
		},
		select(id: string) {
			state.current = id
		},
		add(kind: ViewKind) {
			const layout = layoutOf(kind)
			// Called after its layout, "Board" or "Board 2": a name like any other from then on (view-names.ts).
			const v = makeView(fields(), { name: newViewName(kind, state.all.map((x) => x.name)), kind })
			if (layout.grouped) groupBy(v, fields().find((f) => f.type === 'choice') ?? null)
			state.all.push(v)
			mark(v)
			state.current = v.id
		},
		duplicate(v: ViewConfig) {
			const copy = copyOf(v)
			state.all.push(copy)
			mark(copy)
			state.current = copy.id
		},
		duplicateAs(v: ViewConfig, kind: ViewKind) {
			const copy = copyAs($state.snapshot(v) as ViewConfig, kind, fields(), state.all.map((x) => x.name))
			state.all.splice(state.all.findIndex((x) => x.id === v.id) + 1, 0, copy)
			mark(copy)
			state.current = copy.id
		},
		remove(v: ViewConfig) {
			if (state.all.length < 2) return
			const at = state.all.findIndex((x) => x.id === v.id)
			if (at < 0) return
			state.all.splice(at, 1)
			if (state.saved) delete state.saved[v.id]
			if (state.current === v.id) state.current = state.all[Math.max(0, at - 1)].id
		},
		reset() {
			const fresh = first()
			state.all = fresh.all
			state.current = fresh.current
			if (drafts) state.saved = Object.fromEntries(fresh.all.map((v) => [v.id, draftOf(v)]))
		},
	}
	if (!drafts) return views
	views.changed = changed
	views.save = mark
	views.revert = revert
	views.saveAsNew = (v: ViewConfig) => {
		// The changes go to a copy, after the view; the view goes back to how it was saved.
		const copy = copyOf(v)
		state.all.splice(state.all.findIndex((x) => x.id === v.id) + 1, 0, copy)
		mark(copy)
		revert(v)
		state.current = copy.id
	}
	return views
}
