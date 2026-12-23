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
 *   same views). `load()` is asked at the start, and nothing (null or []) then has it given the views here.
 *   Every saved change goes to `save(all)`, a moment after the last one, with the views as saved (no
 *   unsaved changes, no current view: which view is open stays in this browser).
 *   - `load()` is asked again before each save, and only what changed here is put into its answer: a view
 *     made, changed or deleted on another device meanwhile stays so, and shows here. Where both changed one thing about
 *     one view, the change here is kept. (An answer this visit has already had says nothing new, so
 *     a `load` that always gives the same list is fine, but sees no other device's changes.)
 *   - A change made before `load` answered is put into its answer too, and so are views this browser had
 *     before the app had a `store`. The first visit's views, unchanged, give way to the store's.
 *   - `refresh()` asks it again now, for an app that hears its store changed (another device's change came in).
 *   - Saves go one at a time, the newest views next. One that fails (`load` or `save`) is tried again by itself for as long
 *     as anything is unsaved, and `error` says so. This browser keeps the changes meanwhile, so a reload loses none.
 *   - `load` rejects only when the views can't be read (null when there are none yet). Nothing is sent while it
 *     does, so the first visit's views never replace ones it couldn't read.
 *   - Views that match the ones here keep their objects, so a view on screen isn't drawn again.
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
 * A view that can't be read (one a later version of the app kept, or one damaged) isn't listed, and is
 * kept as it was: it's written back in its place with every save, here and in the store, so a version
 * that can read it still has it.
 *
 * A typed search is never kept, here or in the store (savedCopy): a view opens with no search,
 * as in Notion and Google Sheets, even one kept with a search before this.
 */
import { untrack } from 'svelte'
import { mergeList, mergeValue, sameText, sameValue } from '@parasolui/ui/merge-values'
import { persisted } from '@parasolui/ui/persisted'
import { errorText } from '@parasolui/ui/sync'
import { askBeforeLeaving, SaveLine } from '@parasolui/ui/unsaved'
import type { Field } from './core/model'
import { groupBy, makeView, newId, type ViewConfig, type ViewKind } from './core/view'
import { layoutOf } from './layouts'
import { copyAs, newViewName } from './view-names'
import { applyDraft, draftOf, sameDraft, savedCopy, type ViewDraft } from './view-draft'
import type { SavedViews } from './saved-views'

/** Where an app keeps a source's saved views besides the browser. */
export type ViewStore = {
	/** The saved views as they are now, or null when none have been kept yet. Asked at the start and before each save. Rejects only when they can't be read. */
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
	/** What went wrong, while changes to the views aren't saved (in the store, or with none, in this browser). Reactive. */
	readonly error?: string | null
	/** Back to the starters. */
	reset(): void
	/**
	 * Asks the store for its views again, for when the app hears they changed there (a sync brought in another
	 * device's change): they join the ones here, with what isn't saved yet kept, as before each save. Settles
	 * once they're shown and what was unsaved is sent; rejects when the store can't be read or takes no save.
	 * Without a `store` it does nothing.
	 */
	refresh(): Promise<void>
}

/** `unsent`: the views here have changes the store hasn't had yet. */
/** `had`: with `unsent`, the store's views those changes were made to. */
/** `shared`: the views here have been the store's: it answered with them, or took them. */
/** `version`: the `migrate` the views have had (PersistedViewsOptions.version). */
/** `unread`: what was kept among the views that isn't one this version reads, with its place in the list. */
type Stored = { all: ViewConfig[]; current: string; saved?: Record<string, ViewDraft>; unsent?: boolean; had?: ViewConfig[]; shared?: boolean; version?: number; unread?: Unread[] }
type Unread = { at: number; view: unknown }

const isView = (x: unknown): x is ViewConfig => !!x && typeof x === 'object' && typeof (x as ViewConfig).id === 'string' && typeof (x as ViewConfig).kind === 'string'
const readJSON = (key: string): unknown => {
	try {
		return JSON.parse(localStorage.getItem(key) ?? 'null')
	} catch {
		return null
	}
}
const isStored = (v: unknown): v is Stored => !!v && typeof v === 'object' && Array.isArray((v as Stored).all) && (v as Stored).all.length > 0
/** The views in a list, and the rest with their places. */
const readable = (list: unknown[]) => ({ all: list.filter(isView), unread: list.flatMap((view, at) => (isView(view) ? [] : [{ at, view }])) })
/** The list with what couldn't be read back in its place. */
function withUnread(all: ViewConfig[], unread: Unread[] = []): ViewConfig[] {
	const out: unknown[] = [...all]
	for (const u of unread) out.splice(u.at, 0, u.view)
	return out as ViewConfig[]
}

/** The parts of a view that are one choice each: two changes to them are never mixed. */
const WHOLE = ['sorts', 'filters', 'group', 'subgroup'] as const
/** One view changed here and in the store. */
function mergeView(base: ViewConfig | undefined, mine: ViewConfig, theirs: ViewConfig): ViewConfig {
	const out = { ...(mergeValue(base, mine, theirs) as ViewConfig) }
	for (const part of WHOLE) {
		const from = base && sameValue(base[part], mine[part]) ? theirs : mine
		if (from[part] === undefined) delete out[part]
		else Object.assign(out, { [part]: from[part] })
	}
	return out
}
/** Whether a view says what a first visit's does: nobody has changed it. (Properties the source has gained or lost since don't count.) */
function untouched(v: ViewConfig, starter: ViewConfig): boolean {
	const bare = (x: ViewConfig, y: ViewConfig) => ({ ...x, id: '', search: '', fields: x.fields?.filter((f) => y.fields?.some((g) => g.id === f.id)) })
	return sameValue(JSON.parse(JSON.stringify(bare(v, starter))), JSON.parse(JSON.stringify(bare(starter, v))))
}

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
	const box = persisted<Stored>(key, first(), isStored)
	const state = box.current
	// Read again with what an earlier visit couldn't read: this version may.
	const { all, unread } = readable(withUnread(state.all, state.unread))
	if (unread.length || state.unread) {
		const made = all.length ? all : first().all
		state.all = made
		if (!made.some((v) => v.id === state.current)) state.current = made[0]?.id ?? ''
		if (unread.length) state.unread = unread
		else delete state.unread
	}
	// Whether views were kept here before (else the starters are used, made as they should be).
	const kept = readJSON(key)
	const keptBefore = !!migrate && isStored(kept) && all.length > 0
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
	const savedAll = (): ViewConfig[] => state.all.map((v) => savedCopy(v, drafts ? state.saved?.[v.id] : undefined))
	/** What the store is sent: the views as saved, and what couldn't be read as it was. */
	const toStore = () => withUnread(savedAll(), state.unread)
	/** Shows views from the store, as saved there. */
	const show = (list: ViewConfig[]) => {
		const next = list.map((s) => {
			const here = state.all.find((x) => x.id === s.id)
			// A view that's the same keeps its object (the view on screen isn't drawn again).
			if (here && sameValue(savedCopy(here, drafts ? state.saved?.[here.id] : undefined), s)) return here
			const v: ViewConfig = { ...structuredClone(s), search: here?.search ?? '' }
			// An unsaved change made here stays, over the store's saved view.
			if (here && changed(here)) applyDraft(v, draftOf(here))
			return v
		})
		if (next.length === state.all.length && next.every((v, i) => v === state.all[i])) return
		if (drafts) state.saved = Object.fromEntries(list.map((s) => [s.id, draftOf(s)]))
		state.all = next
		if (!next.some((v) => v.id === state.current)) state.current = next[0]?.id ?? ''
	}

	/** The views as this visit began. */
	const opened = sameText(toStore())

	let line: SaveLine | undefined
	let refresh = async () => {}
	if (store) {
		/** The store's views that the ones here were made from. */
		let had: ViewConfig[] = state.unsent ? ($state.snapshot(state.had) as ViewConfig[] | undefined) ?? [] : savedAll()
		/** What the store has, as text; null until it has answered. */
		let sent: string | null = null
		/** Every answer and save of this visit: the store saying one of them again is no news. */
		const seen = new Set<string>()
		/** The views changed here, or the store hasn't what's here. */
		let dirty = !!state.unsent
		/** `refresh` was called: the store is asked even with nothing to save. */
		let asked = false
		/** Why the last `load` failed with nothing here to save, for `refresh`. */
		let failed: { error: unknown } | null = null

		/** `told`: the app says the store changed, so an answer it gave before (a view made elsewhere and deleted again) is news too. */
		const load = async (told = false) => {
			const kept = await store.load()
			const list = Array.isArray(kept) ? kept : []
			const text = sameText(list)
			const [first, news] = [sent === null, text !== sent && (told || !seen.has(text))]
			if (first) sent = list.length ? text : ''
			seen.add(text)
			if (!list.length || !news) return
			sent = text
			take(list)
		}
		const take = (kept: ViewConfig[]) => {
			const { all: read, unread: rest } = readable(kept)
			// What the store has that can't be read is kept too, and goes back to it with every save.
			const here = state.unsent ? (state.unread ?? []).filter((u) => !rest.some((r) => sameValue(r.view, $state.snapshot(u.view)))) : []
			const both = [...rest, ...here].sort((a, b) => a.at - b.at)
			if (both.length) state.unread = both
			else delete state.unread
			// A view kept with a search (before searches stopped being kept) opens without it.
			const theirs = read.map((v) => ({ ...(migrate ? migrated(structuredClone(v)) : v), search: '' }))
			if (!state.shared) {
				// These views were never the store's: its own come first, and what someone made here joins them.
				const made = starters()
				had = had.filter((v) => theirs.some((t) => t.id === v.id) || made.some((s) => untouched(v, s)))
				const same = new Map(had.map((v) => [v.id, v]))
				const mine = savedAll().map((v) => (same.has(v.id) && untouched(v, same.get(v.id)!) ? same.get(v.id)! : v))
				if (theirs.length) show(mergeList(had, mine, theirs, mergeView))
			} else if (theirs.length) show(mergeList(had, savedAll(), theirs, mergeView))
			had = theirs
			state.shared = true
		}
		/** Notes that everything here is in the store, or that it isn't. */
		const settle = () => {
			dirty = sameText(toStore()) !== sent
			if (dirty) {
				// Noted at once (in this browser), so a reload before the save keeps the change.
				state.had ??= structuredClone(had)
				state.unsent = true
			} else {
				delete state.unsent
				delete state.had
			}
		}
		line = new SaveLine({
			saveAfter,
			waiting: () => dirty || asked,
			send: async () => {
				// In turn with the saves: an answer from before one would take back what it saved.
				const told = asked
				asked = false
				failed = null
				try {
					await load(told)
				} catch (error) {
					// With nothing unsaved there's nothing to try again for: `refresh` says it failed.
					if (!dirty) return void (failed = { error })
					asked = told
					throw error
				}
				const all = JSON.parse(JSON.stringify(toStore())) as ViewConfig[]
				const text = sameText(all)
				if (text !== sent) {
					await store.save(structuredClone(all))
					sent = text
					seen.add(text)
				}
				had = readable(all).all
				state.shared = true
				delete state.had
				settle()
			},
		})
		const opening = Promise.resolve()
			.then(() => load())
			.then(
				() => {
					settle()
					if (dirty) line!.now()
				},
				(e) => {
					// The views here are used meanwhile, and nothing is sent.
					if (dirty) line!.fail(e), line!.retry()
				},
			)
			.finally(() => (ready = true))
		refresh = async () => {
			await opening
			asked = true
			await line!.flush()
			if (failed) throw failed.error
		}
		$effect.root(() => {
			$effect(() => {
				const text = sameText(toStore())
				untrack(() => {
					// Before the store has answered, only a change made in this visit is one to send.
					if (sent === null ? text === opened || dirty : text === sent) return
					if (sent === null && !state.shared && state.all.every((v) => had.some((h) => h.id === v.id && untouched(v, h))) && state.all.length === had.length) return
					dirty = true
					state.had ??= structuredClone(had)
					state.unsent = true
					line!.changed()
				})
			})
		})
	}
	// Changes that neither the store nor this browser would take: closing the tab asks.
	$effect.root(() => {
		$effect(() => {
			if (!box.error) return
			return askBeforeLeaving(() => !!box.error && sameText(toStore()) !== opened && (!line || line.error !== null || line.busy))
		})
	})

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
		get error() {
			const e = line ? line.error : box.error
			return e ? errorText(e) : null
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
		refresh: () => refresh(),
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
