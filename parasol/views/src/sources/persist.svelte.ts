/**
 * Keeps a MemorySource's edits across visits, in localStorage (or any storage like it).
 *
 *   const { source } = persistSource(new MemorySource(FIELDS, seedRows), { key: 'pokedex:journal', version: 1 })
 *
 * The seed comes from code: the source is made with it, then what was saved under `key` replaces
 * it. Every change after that saves (fields, rows and row pages). `only: ['favorite']` saves just
 * those fields' values and lays them over the seed's rows by id, for data the app builds itself
 * (fetched rows with one field the person sets): new seed rows and fields then show as they come.
 * Rows fetched after this call can start empty and arrive with `source.load(rows)`: the saved
 * values are laid over them as they load, and kept for rows that haven't arrived yet.
 *
 *   const { source } = persistSource(new MemorySource(FIELDS, []), { key: 'artworks', only: ['favorite'] })
 *   source.load(await fetchArtworks())   // each row's saved `favorite` is back
 *
 * `only: 'settings'` saves just the properties' settings (a page cover's height, options' order and
 * colors, number and date formats, names), for an app whose rows are in its own database. Only what
 * differs from the fields the source was made with is saved, setting by setting, so the app's next
 * version still changes the rest. Settings of a property the app no longer has are kept in the store,
 * unused, and come back with it. Properties added or deleted aren't saved: their values are in the app's
 * rows, so they're the app's to keep. Wait for `ready` before drawing, so the first paint has them.
 *
 *   const { source, ready } = persistSource(new MemorySource(FIELDS, rows), { key: 'notes', only: 'settings', store })
 *   await ready
 *
 * `version` is the shape of what's saved. Data of an older version goes to `migrate(saved, from)`,
 * which returns it in this version's shape, or null to drop it and start from the seed. Data saved before
 * there was a version (or by other code) comes as `from` 0.
 *
 * Saved data that can't be used is never written over: it isn't JSON, a newer version of the app saved
 * it, `migrate` threw or there is none. `unreadable` and `error` say so, nothing is saved, and closing the
 * tab asks once something changed. Show that instead of the seed, which looks like an empty app (SaveNotice
 * does): the person can reload, or `startAgain()`, which keeps the old data as a copy.
 *
 * Two tabs (or two visits) can have it open: a save puts this tab's changes into what's saved by then, cell by
 * cell and page by page, and each takes in what the other saved. Where both changed the same cell, the last one stays;
 * the same block of a page, this tab's stays and the other page is in `copies`.
 *
 * Storage that's full or blocked never breaks the source: it keeps working in memory, `error` and `onError` say
 * why, the save is tried again, and closing the tab asks first.
 *
 * `store` keeps it somewhere else instead: a file or a database through your app's own code (an
 * Electron app's main process over IPC, a server). It answers later, so the source shows the seed
 * until `ready`; edits made before then are laid over what the store had. Saves wait for a quiet
 * moment (`saveAfter`, 1.5 s at most), go one at a time, and are tried again until they're through. With nothing saved yet, `load`
 * answers null: one that throws or rejects means the data couldn't be read (`unreadable` is `'store'`).
 *
 *   const { source, ready } = persistSource(new MemorySource(FIELDS, []), {
 *   	key: 'tasks',
 *   	store: { load: (key) => window.api.load(key), save: (key, saved) => window.api.save(key, saved) },
 *   })
 *
 * `save` gets the whole source, so before each one `load` is asked again and what others saved is merged in. Tabs
 * of one browser take turns. Two devices can't: one that saves between the other's `load` and `save` is written over. Where people
 * (or devices) share a source, give the store `saveChanges`, which gets only what changed, or use `QuerySource`.
 *
 * A tab closed before the store confirmed loses nothing: as the page leaves, the
 * changes it hasn't confirmed also go to localStorage (`@parasolui/ui/unsaved`), and the next
 * visit lays them over what the store has. Only what changed
 * is kept there (the rows and pages touched), never the whole source. What can't go in (its row was deleted
 * since, or its page was changed later) is kept in `copies`.
 *
 * Every page has to be in the source (`bodies`), since one that isn't there counts as deleted. A source
 * that reads its pages when they open (it has `loadBody` or `bodyLoaded`) throws here; `only: 'settings'`
 * keeps no pages, so it takes one. For pages read on demand use `QuerySource`.
 *
 * Before the page goes away on purpose (a reload into a new version), `await flush()`: it sends what
 * is still waiting for that quiet moment and settles once the store has it. When someone signs out, `await clear()`.
 */
import { sameValue, setOwn } from '@parasolui/ui/merge-values'
import { askBeforeLeaving, changeTime, keepUnsaved, KeptCopies, SaveLine, type Change, type KeptUnsaved } from '@parasolui/ui/unsaved'
import type { DataSource, Field, SourceChange, Value } from '../core/model'
import { setPage, type MemoryRow, type MemorySource } from './memory.svelte'
import { changedSettings, settingText, withSettings, type SavedSettings, type SkipSetting } from './field-settings'
import { changesOf, isSaved, layOver, mark, mergeSaved, shapeOf, type Left, type Lost, type SavedChange, type SavedSource, type Stored } from './saved-source'

export type { SavedChange, SavedSource } from './saved-source'

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** Where `store` keeps a source: your app's own code, which may answer later. `saved` is plain JSON. */
export type SourceStore = {
	/** What was saved under `key`, or null when there's nothing yet. Throws or rejects only when it can't be read: nothing is saved over it then. Asked again before each `save`. */
	load(key: string): Promise<unknown> | unknown
	/** Keeps `saved` under `key`, whole: hand all of it back from `load`. Throws or rejects when it isn't kept, and it's tried again. */
	save(key: string, saved: unknown): Promise<void> | void
	/**
	 * Saves only what changed, each to its own row, so nothing anyone else saved is written over. Once something is saved, it's called instead of `save`.
	 * All or none, in order; `load` still answers with everything, in the shape `save` got (`v` with it).
	 */
	saveChanges?(key: string, changes: SavedChange[]): Promise<void> | void
	/** Forgets what's under `key` (for `clear`). */
	remove?(key: string): Promise<void> | void
}

/**
 * Why what's saved can't be used: `damaged` (cut short, or not a source), `newer` (a later version of the
 * app saved it), `older` (an earlier one did, and there's no `migrate`), `migrate` (it threw, or gave back something else),
 * `store` (it couldn't be reached: `load` failed, or the browser blocks storage).
 */
export type Unreadable = 'damaged' | 'newer' | 'older' | 'migrate' | 'store'

export type PersistOptions = {
	/** The storage key. Give it the app's prefix (`pokedex:journal`). */
	key: string
	/** The shape of what's saved; bump it when that changes, and give `migrate` for what's saved already. Defaults to 1. */
	version?: number
	/** Turns saved data of an older version, `from` (0: saved without a version), into this version's shape; null drops it for good. */
	migrate?: (saved: unknown, from: number) => SavedSource | null
	/** Save only these fields' values, over the seed's rows (by id), or only the properties' `'settings'`, over the source's fields. Missing: save everything. */
	only?: string[] | 'settings'
	/** With `only: 'settings'`: true for a setting the app keeps itself (options that are its own table's rows), which is neither saved nor restored. */
	skip?: SkipSetting
	/** Where to keep it; defaults to localStorage. null keeps nothing. */
	storage?: StorageLike | null
	/** Keep it in your app's own store instead of `storage` (a file, SQLite over IPC, a server). */
	store?: SourceStore
	/** With `store`: how long (ms) after the last change it's sent. 300 unless given; typing without a pause is sent every 1.5 s. */
	saveAfter?: number
	/** Called when what's saved can't be read (nothing is saved then), and when saving starts failing (again if it fails after working once more). */
	onError?: (error: unknown) => void
}

export type PersistedSource<S extends MemorySource> = {
	source: S
	/** Whether saved data replaced the seed. */
	readonly restored: boolean
	/** Settles once saved data is back (at once without `store`), or couldn't be read: check `error` before drawing the app. */
	ready: Promise<void>
	/** The last failure to read or save, until that works: null then. Reactive. */
	readonly error: unknown
	/** Why what's saved can't be used, or null. While it's set nothing is saved, and the source shows the seed. Reactive. */
	readonly unreadable: Unreadable | null
	/** What's saved, as it is, while it's `unreadable` (for a download). Null when it couldn't be reached. */
	readonly raw: unknown
	/** Something isn't confirmed saved yet. Reactive. */
	readonly unsaved: boolean
	/** Versions of rows and pages that couldn't go in, kept until discarded. SaveNotice shows them. */
	readonly copies: KeptCopies
	/** Saves now (each change already does). */
	save(): void
	/**
	 * Sends any change that hasn't been saved and settles once it's kept: with `store`, when the store
	 * has it. Nothing to save settles at once. Rejects with the store's error when the save fails, after
	 * `error` and `onError` have it; the change stays here, and calling it again tries again. A change
	 * made after `store` couldn't be read is never sent: it rejects with that error.
	 */
	flush(): Promise<void>
	/**
	 * After `unreadable`: saves what's here in place of it, once the old data is in `copies`. False (and nothing changes)
	 * when there's no room in this browser to keep it.
	 */
	startAgain(): boolean
	/**
	 * Forgets what's saved, `copies` and what closed tabs left, also a save on its way (await it when signing out); the source keeps its
	 * data, and the next change saves again.
	 */
	clear(): Promise<void>
	/** Sends what isn't saved once more, then stops saving. */
	stop(): void
}

/** What's saved, read: nothing, a source, or why it can't be used. */
type Read = { none: true } | { stored: Stored } | { why: Unreadable; error: unknown }
/** A version of the source, and the save it came from. */
type Version = { state: SavedSource; at: number; by?: string }

const parsed = (raw: unknown): Stored => raw as Stored

/** Keeps `source` as the comment at the top of this file says. Throws for a source that reads its pages on demand, unless `only` is `'settings'`. */
export function persistSource<S extends MemorySource>(source: S, options: PersistOptions): PersistedSource<S> {
	const { key, version = 1, migrate, skip, onError, store, saveAfter = 300 } = options
	const justSettings = options.only === 'settings'
	const only = Array.isArray(options.only) ? options.only : undefined
	const late = source as DataSource
	if (!justSettings && (late.bodyLoaded || late.loadBody))
		throw new Error(
			`[@parasolui/views] persistSource (key "${key}") can't keep a source that reads its pages when they open (it has ${late.loadBody ? 'loadBody' : 'bodyLoaded'}): a page that isn't loaded would be saved as deleted. Load every page before this call and leave loadBody and bodyLoaded out, use only: 'settings', or use QuerySource.`,
		)
	/** This open tab. */
	const me = Math.random().toString(36).slice(2)
	const shipped = source.fields.map((f) => f.id)
	let restored = false
	let unreadable = $state.raw<Unreadable | null>(null)
	let raw: unknown = null
	/** Something changed here that no save has confirmed. */
	let unsaved = $state(false)
	/** A save is on its way. */
	let sending = $state(false)
	const copies = new KeptCopies(key)
	let storage: StorageLike | null = null
	let blocked: unknown = null
	try {
		// Reading localStorage itself throws where the browser blocks it.
		storage = store ? null : options.storage === undefined ? (globalThis.localStorage ?? null) : options.storage
	} catch (e) {
		blocked = e
	}

	/** Saved data in this version's shape, or why it can't be. */
	const readSaved = (from: unknown): Read => {
		if (from == null) return { none: true }
		const v = typeof from === 'object' && typeof parsed(from).v === 'number' ? parsed(from).v : 0
		if (v > version) return { why: 'newer', error: new Error('This data was saved by a newer version of the app.') }
		let saved: unknown = from
		if (v < version) {
			if (!migrate) return { why: 'older', error: new Error('This data was saved by an older version of the app, and there’s no `migrate` for it.') }
			try {
				saved = migrate(structuredClone(from), v)
			} catch (error) {
				return { why: 'migrate', error }
			}
			if (saved === null) return { none: true }
		}
		if (!isSaved(saved) || !!saved.settings !== justSettings) return { why: v < version ? 'migrate' : 'damaged', error: new Error('This data isn’t in a shape the app knows.') }
		const { at, by, seen } = parsed(from)
		return { stored: { ...saved, v: version, at, by, seen } }
	}
	const readText = (text: string | null): Read => {
		if (text === null) return { none: true }
		try {
			return readSaved(JSON.parse(text))
		} catch (error) {
			return { why: 'damaged', error }
		}
	}

	// With `only`: the saved values by row id. Rows that arrive later (a fetch that lands after this
	// call, `source.load(rows)`) get them too, and a row not loaded yet keeps its saved values, so a
	// save before the fetch lands never drops them.
	let kept = new Map<string, Record<string, Value>>()
	/** With `only`: rows the person changed (one that only loaded is no change of theirs). */
	const touched = new Set<string>()
	if (only) {
		const load = source.load.bind(source)
		source.load = (rows: MemoryRow[], fields?: Field[]) =>
			load(
				rows.map((r) => {
					const got = kept.get(r.id)
					if (!got) return r
					const values = { ...r.values }
					for (const f of only) if (Object.hasOwn(got, f)) values[f] = got[f]
					return { id: r.id, values }
				}),
				fields,
			)
	}
	/** With `only`: a row's values that are saved. */
	const pick = (r: MemoryRow) => Object.fromEntries(only!.filter((f) => Object.hasOwn(r.values, f)).map((f) => [f, r.values[f]]))

	// With `only: 'settings'`: the fields as the app gives them, what's saved over them, and that as
	// it was last confirmed, so an edited row (which changes no setting) sends nothing.
	const fieldsNow = () => $state.snapshot(source.fields) as Field[]
	let given = justSettings ? fieldsNow() : []
	let settings: SavedSettings = {}
	let sentSettings: string | null = settingText({})
	/** What's changed now, with what was kept for properties that aren't there. */
	const settingsNow = (): SavedSettings => {
		const now = fieldsNow()
		const gone = Object.entries(settings).filter(([id]) => !now.some((f) => f.id === id))
		return { ...changedSettings(given, now, skip), ...Object.fromEntries(gone) }
	}
	const loadSource = source.load.bind(source)
	if (justSettings) {
		// New fields from the app are its new defaults: what's changed goes over them.
		source.load = (rows: MemoryRow[], fields?: Field[]) => {
			if (!fields) return loadSource(rows)
			settings = settingsNow()
			given = $state.snapshot(fields) as Field[]
			loadSource(rows, withSettings(given, settings, skip))
		}
	}

	const rowsNow = () => (source.raw ? [...source.data] : ($state.snapshot(source.data) as MemoryRow[]))
	/** Everything that's saved, as it is here now. */
	const whole = (): SavedSource => {
		if (justSettings) return { rows: [], settings: settingsNow() }
		const bodies: Record<string, unknown> = {}
		for (const id of Object.keys(source.bodies)) setOwn(bodies, id, $state.snapshot(source.bodies[id]))
		if (!only) return { rows: rowsNow(), fields: fieldsNow(), bodies, trash: source.trash }
		const all = new Map(kept)
		for (const r of rowsNow()) {
			const values = pick(r)
			if (Object.keys(values).length) all.set(r.id, values)
			else all.delete(r.id)
		}
		return { rows: [...all].map(([id, values]) => ({ id, values })), bodies }
	}

	let applying = false
	/** Puts a version of the source in place of what's here, touching only what differs. */
	const show = (saved: SavedSource, was: SavedSource | null) => {
		applying = true
		// Its own copy: what's compared against later must not change with the source.
		const next = source.raw ? saved : structuredClone(saved)
		try {
			if (justSettings) {
				settings = next.settings!
				const fields = new Map(withSettings(given, settings, skip).map((f) => [f.id, f]))
				loadSource($state.snapshot(source.data) as MemoryRow[], fieldsNow().map((f) => fields.get(f.id) ?? f))
				return
			}
			const bodies = next.bodies ?? {}
			for (const id of Object.keys(source.bodies)) if (!Object.hasOwn(bodies, id)) delete source.bodies[id]
			for (const id of Object.keys(bodies)) if (!Object.hasOwn(source.bodies, id) || !sameValue($state.snapshot(source.bodies[id]), bodies[id])) setPage(source, id, structuredClone(bodies[id]))
			if (only) {
				kept = new Map(next.rows.map((r) => [r.id, r.values]))
				source.load($state.snapshot(source.data) as MemoryRow[])
				return
			}
			if (next.trash) source.trash = next.trash
			const sameFields = !next.fields || (!!was && sameValue(was.fields, next.fields))
			const sameRows = !!was && was.rows.length === next.rows.length && was.rows.every((r, i) => r.id === next.rows[i].id)
			if (!sameFields || !sameRows) return source.load(next.rows, next.fields)
			const changed = next.rows.filter((r, i) => !sameValue(r.values, was!.rows[i].values))
			if (changed.length) source.put(changed)
		} finally {
			applying = false
		}
	}

	/** The last version that came from elsewhere (the store, another tab, the seed): what this tab's changes are changes of. */
	let base: Version = { state: { rows: [] }, at: 0 }
	/** The last version this tab sent, whether or not it was confirmed. */
	let sent: Version | null = null
	/** The time of the newest save known of, so a save is always later than it. */
	let storedAt = 0
	/** The last save it has in it of each tab. */
	let seen: Record<string, number> = {}
	/** Nothing is saved: the next save is whole. */
	let nothing = true
	/** `clear` or `startAgain`: what's still there isn't asked for before the next save. */
	let fresh = false

	/** What changed here since the last confirmed save, and when. */
	type Touch = { at: number; fields: Set<string>; body?: boolean; added?: boolean }
	const rowsChanged = new Map<string, Touch>()
	const changedAt = { fields: 0, order: 0, purged: 0 }
	/** What that was confirmed as. */
	let confirmed: SavedSource = base.state
	/** The times of what closed tabs left that's in here and not confirmed yet. */
	let laid: number[] = []
	const touch = (row: string, at: number, fields: Iterable<string>, more: { body?: boolean; added?: boolean } = {}) => {
		const was = rowsChanged.get(row)
		rowsChanged.set(row, { at, fields: new Set([...(was?.fields ?? []), ...fields]), body: more.body || was?.body, added: more.added || was?.added })
	}
	const note = ({ changes = [], fields, order, outside }: SourceChange) => {
		// With `only`, rows that load bring no change of the person's.
		if (justSettings || (only && outside)) return
		const at = changeTime(storedAt)
		for (const c of changes) {
			if (only) touched.add(c.row)
			touch(c.row, at, c.fields, { body: c.body, added: c.kind === 'add' })
			// Its place, and the fields for the next number of an ID property.
			if (c.kind === 'add') changedAt.order = changedAt.fields = at
		}
		if (fields) changedAt.fields = at
		if (order) changedAt.order = at
		if (!changes.length && !fields && !order) changedAt.purged = at
	}
	let answered = !store
	const notConfirmed = (): Change<Left>[] => {
		// What the store has couldn't be read: closing asks instead.
		if (unreadable) return []
		const shape = { by: me, ...(answered ? { v: version } : { early: version }), ...(laid.length ? { laid } : {}) }
		if (justSettings) {
			const now = settingsNow()
			return settingText(now) === sentSettings ? [] : [{ id: 'settings', value: { ...shape, settings: now, was: confirmed.settings ?? {} }, at: changeTime(storedAt) }]
		}
		const rows = new Map(source.data.map((r) => [r.id, r]))
		const old = new Map(confirmed.rows.map((r) => [r.id, r.values]))
		const out: Change<Left>[] = [...rowsChanged].map(([id, c]) => {
			const r = rows.get(id)
			if (!r) return { id: `row:${id}`, at: c.at, value: { ...shape, row: null } }
			const from = uncopied.get(id) ?? confirmed
			const was = from === confirmed ? old.get(id) : from.rows.find((o) => o.id === id)?.values
			const body = c.body || c.added ? { body: Object.hasOwn(source.bodies, id) ? source.bodies[id] : null, bodyWas: mark(from.bodies && Object.hasOwn(from.bodies, id) ? from.bodies[id] : null) } : {}
			const changed = [...c.fields].filter((f) => !only || only.includes(f))
			return {
				id: `row:${id}`,
				at: c.at,
				value: { ...shape, row: { values: only ? pick(r) : r.values, changed, ...(was ? { was: Object.fromEntries(changed.filter((f) => Object.hasOwn(was, f)).map((f) => [f, was[f]])) } : {}), ...body, ...(c.added ? { added: true } : {}) } },
			}
		})
		if (only) return out
		if (changedAt.fields) out.push({ id: 'fields', at: changedAt.fields, value: { ...shape, fields: source.fields, was: confirmed.fields ?? [] } })
		if (changedAt.order) out.push({ id: 'order', at: changedAt.order, value: { ...shape, order: [...rows.keys()] } })
		if (changedAt.purged) {
			const still = new Set([...rows.keys(), ...source.trash.map((t) => t.row.id)])
			out.push({ id: 'purged', at: changedAt.purged, value: { ...shape, purged: (confirmed.trash ?? []).map((t) => t.row.id).filter((id) => !still.has(id)) } })
		}
		return out
	}

	/** Counts everything that differs from `was` as changed here. */
	const touchAll = (was: SavedSource, now: SavedSource): boolean => {
		const changes = changesOf(was, now)
		const at = changeTime(storedAt)
		for (const c of changes) {
			if (c.type === 'row') touch(c.id, at, [...Object.keys(c.values), ...c.unset], { body: 'body' in c, added: !was.rows.some((r) => r.id === c.id) })
			else if (c.type === 'remove') touch(c.id, at, [])
			else if (c.type === 'fields') changedAt.fields = at
			else if (c.type === 'order') changedAt.order = at
			else if (c.type === 'trash') changedAt.purged = at
		}
		return changes.length > 0
	}
	/** Rows whose other version has no room for its copy yet, with what this tab's was made from. */
	const uncopied = new Map<string, SavedSource>()
	/**
	 * Keeps a copy of what lost out. Until it's stored, `from`, what a closed tab left that it's in, stays where it is. Where it's the
	 * store's version, `was` is what both were made from: what this tab leaves is still a change of that, so the next visit
	 * finds the two apart again and makes the copy then.
	 */
	const keepCopy = (lost: Lost, from?: Change, was?: SavedSource) => {
		const visit = cleared
		const settled = () => {
			if (visit !== cleared) return
			if (was) uncopied.delete(lost.of)
			if (!from) return
			const at = still.indexOf(from)
			still = still.filter((_, i) => i !== at)
			// (What's laid over the source is forgotten once that's saved.)
			if (!laid.length) leaving?.taken(still)
		}
		if (copies.keep(lost, settled)) return
		if (from) still.push(from)
		if (was && !uncopied.has(lost.of)) uncopied.set(lost.of, was)
	}
	/** What's saved can't be used: nothing is saved over it. */
	const stopSaving = (why: Unreadable, error: unknown) => {
		unreadable = why
		blocked = error
		line.fail(error)
	}
	/** Takes in what's saved now, by another tab or an earlier save of this one. False when it can't be used. */
	const takeIn = (read: Read, from: unknown): boolean => {
		if ('why' in read) {
			raw = from
			stopSaving(read.why, read.error)
			return false
		}
		if ('none' in read) {
			// Emptied elsewhere: this tab's next save is whole.
			nothing = true
			return true
		}
		nothing = false
		const { stored } = read
		const at = stored.at ?? 0
		storedAt = Math.max(storedAt, at)
		// This tab's own, or one it has.
		if (stored.by === me || (at && at === base.at && stored.by === base.by)) return true
		// Where the other tab had this one's last save, what changed here since is what's merged; where it hadn't, all of it is.
		const was = sent && stored.seen?.[me] === sent.at ? sent.state : base.state
		let mine = whole()
		if (only) {
			const known = new Set(was.rows.map((r) => r.id))
			mine = { ...mine, rows: mine.rows.filter((r) => known.has(r.id) || touched.has(r.id)) }
		}
		const { saved, lost } = mergeSaved(was, mine, stored)
		for (const l of lost) keepCopy(l, undefined, was)
		if (!sameValue(saved, mine)) show(saved, only ? null : mine)
		base = { state: stored, at, by: stored.by }
		seen = { ...stored.seen, ...(stored.by ? { [stored.by]: at } : {}) }
		sent = null
		confirmed = stored
		// What the other one hadn't seen goes back.
		let back = touchAll(stored, saved)
		if (justSettings) back = settingText(stored.settings) !== settingText(saved.settings)
		if (justSettings) sentSettings = settingText(stored.settings)
		if (back && !unsaved) {
			unsaved = true
			if (answered) line.changed()
		}
		return true
	}

	/** With `store`: keeps what it hasn't confirmed as the page leaves. */
	let leaving: KeptUnsaved | null = null
	/** What closed tabs left that can't go in yet: it stays where it is. */
	let still: Change[] = []
	/** Counts `clear`s: a save from before one is dropped. */
	let cleared = 0
	let removing: Promise<unknown> = Promise.resolve()

	/** This version, ready to be saved. */
	const pack = (state: SavedSource): Stored => {
		storedAt = changeTime(storedAt)
		const latest = Object.entries({ ...seen, [me]: storedAt })
			.sort(([, a], [, b]) => b - a)
			.slice(0, 20)
		const { bodies, trash, ...rest } = state
		return {
			v: version,
			...rest,
			...(bodies && Object.keys(bodies).length ? { bodies } : {}),
			...(trash?.length ? { trash } : {}),
			...(only || justSettings ? {} : { shipped }),
			at: storedAt,
			by: me,
			seen: Object.fromEntries(latest),
		}
	}
	/** A save of `state` got there. */
	const got = (state: SavedSource, at: number, whenSent: number) => {
		nothing = fresh = false
		confirmed = state
		for (const [id, c] of rowsChanged) if (c.at <= whenSent) rowsChanged.delete(id)
		for (const k of ['fields', 'order', 'purged'] as const) if (changedAt[k] <= whenSent) changedAt[k] = 0
		if (state.settings) sentSettings = settingText(state.settings)
		laid = []
		leaving?.taken(still)
		leaving?.confirmed()
		if (!store || typeof BroadcastChannel === 'undefined') return
		const tell = channel ?? new BroadcastChannel(`parasol:${key}`)
		tell.postMessage(at)
		if (!channel) tell.close()
	}

	/** Runs `work` while no other tab of this browser saves this source. */
	const inTurn = async (work: () => Promise<void>) => {
		if (typeof navigator === 'undefined' || !navigator.locks) return work()
		let done!: Promise<void>
		await navigator.locks.request(`parasol:${key}`, () => {
			done = work()
			// One that's never answered doesn't keep the other tabs waiting for good.
			return Promise.race([done.catch(() => {}), new Promise((r) => setTimeout(r, 15_000))])
		})
		return done
	}
	/** Sends what's here to the store. */
	const toStore = async (): Promise<void> => {
		await removing
		const visit = cleared
		const changed = store!.saveChanges
		if (!fresh && (nothing || !changed)) {
			const now = await store!.load(key)
			if (visit !== cleared) return
			if (!takeIn(readSaved(now), now)) throw blocked
		}
		const state = $state.snapshot(whole()) as SavedSource
		// (A snapshot loses a page whose row is called `__proto__`.)
		if (state.bodies) state.bodies = whole().bodies
		if (justSettings && settingText(state.settings) === sentSettings) return void (unsaved = false)
		if (only) kept = new Map(state.rows.map((r) => [r.id, r.values]))
		const first = nothing
		const stored = pack(state)
		const before = confirmed
		if (first || !changed) sent = { state, at: stored.at! }
		sentSettings = null
		unsaved = false
		sending = true
		try {
			if (first || !changed) await store!.save(key, stored)
			else {
				const changes = changesOf(before, state)
				if (changes.length) await changed.call(store, key, changes)
				// Nobody else can have written over it.
				base = { state, at: stored.at!, by: me }
			}
		} catch (e) {
			if (visit === cleared) unsaved = true
			throw e
		} finally {
			sending = false
		}
		if (visit === cleared) got(state, stored.at!, stored.at!)
	}

	/** What localStorage holds, as this tab last read or wrote it. */
	let text: string | null = null
	/** Saves to localStorage, at once: a tab that closes next has it. */
	const toStorage = (): void => {
		const now = storage!.getItem(key)
		if (now !== text && !fresh) {
			text = now
			if (!takeIn(readText(now), now)) throw blocked
		}
		const state = whole()
		if (justSettings && !nothing && settingText(state.settings) === sentSettings) return void (unsaved = false)
		if (only) kept = new Map(state.rows.map((r) => [r.id, r.values]))
		const stored = pack(state)
		unsaved = true
		const next = JSON.stringify(stored)
		storage!.setItem(key, next)
		text = next
		unsaved = false
		sent = { state: source.raw ? state : (JSON.parse(next) as Stored), at: stored.at! }
		got(sent.state, stored.at!, stored.at!)
	}

	const line = new SaveLine({
		waiting: () => unsaved && !unreadable && !!(store || storage),
		send: () => (store ? inTurn(toStore) : toStorage()),
		saveAfter,
		// While it's being made, the app has nothing to act on yet: just after.
		onError: (e) => (made ? onError?.(e) : queueMicrotask(() => onError?.(e))),
	})
	let made = false
	/** Saves now. */
	const saveNow = (): void => {
		if (unreadable || !answered) return
		if (store) return line.now()
		if (!storage) return void (unsaved = false)
		try {
			toStorage()
			line.reset()
		} catch (e) {
			// Full or blocked: the change holds for this visit, and is tried again.
			unsaved = true
			line.fail(e)
			line.retry()
		}
	}

	/** Puts what's saved in place of the seed, with what closed tabs left and what was typed before it came laid over it. */
	const open = (from: unknown, read: Read, early: boolean): void => {
		const seed = base.state
		if ('why' in read) return void takeIn(read, from)
		const left = (leaving?.left() ?? []) as Change[]
		still = []
		let laidOver = false
		const lay = (over: Stored, changes: Change[]): Stored => {
			if (!changes.length) return over
			const { saved, lost } = layOver(over, changes, !!only)
			for (const l of lost) keepCopy(l.copy, l.change)
			laid.push(...changes.map((c) => c.at))
			laidOver ||= !sameValue({ ...saved, bodies: saved.bodies ?? {} }, { ...over, bodies: over.bodies ?? {} })
			return saved
		}
		const newer = left.filter((c) => (shapeOf(c) ?? Infinity) > version)
		still.push(...newer)
		const usable = left.filter((c) => !newer.includes(c))
		// What was left by the version that saved it goes in first, and is brought up to date with it.
		const v = 'stored' in read && typeof parsed(from).v === 'number' ? parsed(from).v : version
		const sameShape = usable.filter((c) => shapeOf(c) === v)
		let stored: Stored
		if ('none' in read) stored = lay({ ...seed, v: version }, sameShape)
		else {
			const was = read.stored
			base = { state: was, at: was.at ?? 0, by: was.by }
			seen = { ...was.seen, ...(was.by ? { [was.by]: was.at ?? 0 } : {}) }
			storedAt = base.at
			nothing = false
			stored = was
			if (sameShape.length && isSaved(from)) {
				const over = lay(parsed(from), sameShape)
				if (laidOver && v !== version) read = readSaved(over)
				if (laidOver) stored = v === version ? over : 'stored' in read ? read.stored : was
			}
		}
		// The rest is of a version in between: each is brought up to date by itself.
		const others: Change[] = []
		for (const c of usable) {
			const shape = shapeOf(c)!
			if (shape === v) continue
			if (shape === version) others.push(c)
			else {
				const row = (c.value as Left).row
				if (!row) {
					if (row === null) others.push(c)
					continue
				}
				const id = c.id.slice('row:'.length)
				const one = readSaved({ v: shape, rows: [{ id, values: row.values }], bodies: row.body ? { [id]: row.body } : {} })
				const made = 'stored' in one ? one.stored.rows[0] : undefined
				if (made) others.push({ ...c, value: { v: version, by: (c.value as Left).by, row: { values: made.values, body: 'body' in row ? ((one as { stored: Stored }).stored.bodies?.[id] ?? null) : undefined, added: row.added } } })
				else keepCopy({ of: id, why: 'older', value: { values: row.values, body: row.body ?? null } }, c)
			}
		}
		stored = lay(stored, others)
		if (still.length) laid = laid.filter((at) => !still.some((c) => c.at === at))
		confirmed = 'none' in read && nothing ? seed : base.state
		let next: SavedSource = stored
		// A property this version of the app added isn't in what an earlier one saved.
		if (!only && !justSettings && stored.fields) {
			const had = new Set([...stored.fields.map((f) => f.id), ...(parsed(from)?.shipped ?? [])])
			const added = (seed.fields ?? []).filter((f) => !had.has(f.id))
			if (added.length) next = { ...stored, fields: [...stored.fields, ...added] }
		}
		if (justSettings) sentSettings = settingText(confirmed.settings ?? {})
		if (!nothing || laidOver) {
			let mine: SavedSource | null = null
			if (early) {
				mine = whole()
				if (only) mine = { ...mine, rows: mine.rows.filter((r) => touched.has(r.id)) }
				const merged = mergeSaved(seed, mine, next)
				for (const l of merged.lost) keepCopy(l, undefined, seed)
				next = merged.saved
			}
			show(next, null)
			restored = true
		}
		if (laidOver) {
			unsaved = true
			touchAll(confirmed, stored)
		}
		if (!unsaved && !laid.some((at) => still.some((c) => c.at === at))) leaving?.taken(still)
	}

	// `rows` may be the app's own objects, changed in place later: what's compared against is a copy.
	const start = () => (base = { state: source.raw ? whole() : (structuredClone(whole()) as SavedSource), at: 0 })
	let changedEarly = false
	const fromStorage = (): void => {
		try {
			text = storage!.getItem(key)
		} catch (e) {
			takeIn({ why: 'store', error: e }, null)
			return
		}
		const now = readText(text)
		if ('why' in now) takeIn(now, text)
		else open(text === null ? null : JSON.parse(text), now, false)
	}
	start()
	confirmed = base.state
	leaving = store ? keepUnsaved(key, notConfirmed, () => unsaved && saveNow()) : null
	if (storage) fromStorage()
	const ready: Promise<void> = store
		? Promise.resolve()
				.then(() => store.load(key))
				.then(
					(from) => open(from, readSaved(from), changedEarly),
					(e) => {
						takeIn({ why: 'store', error: e }, null)
						console.error(`Couldn’t read “${key}”, so changes to it aren’t saved in this visit.`, e)
					},
				)
				.then(() => {
					answered = true
					if (unsaved) saveNow()
				})
		: Promise.resolve()

	const changed = (change: SourceChange) => {
		if (applying) return
		note(change)
		unsaved = true
		if (!answered) changedEarly = true
		else if (!store) saveNow()
		else if (!unreadable) line.changed()
	}

	// Another tab saved: take it in.
	let channel: BroadcastChannel | undefined
	let heard: ((e: StorageEvent) => void) | undefined
	if (store && typeof BroadcastChannel !== 'undefined') {
		channel = new BroadcastChannel(`parasol:${key}`)
		channel.onmessage = async () => {
			await ready
			await line.idle()
			const visit = cleared
			try {
				const now = await store.load(key)
				if (visit === cleared && !unreadable) takeIn(readSaved(now), now)
			} catch {
				// The next save asks again, and says so if it still can't.
			}
		}
	} else if (storage && options.storage === undefined && typeof window !== 'undefined') {
		heard = (e) => {
			if ((e.key !== key && e.key !== null) || unreadable) return
			const now = storage!.getItem(key)
			if (now === text) return
			text = now
			takeIn(readText(now), now)
		}
		window.addEventListener('storage', heard)
	}
	// Asks before the tab closes where what's typed can't be kept in this browser either.
	const unask = askBeforeLeaving(() => unsaved && (!!unreadable || !!storage))

	const flush = async () => {
		await ready
		if (unsaved && unreadable) throw blocked
		if (!storage && !store) return
		await line.flush()
		if (unsaved && unreadable) throw blocked
	}
	const unsubscribe = source.subscribe(changed)
	made = true
	const forget = (again = false) => {
		cleared++
		uncopied.clear()
		unsaved = false
		unreadable = null
		raw = blocked = text = null
		settings = {}
		sentSettings = settingText({})
		rowsChanged.clear()
		changedAt.fields = changedAt.order = changedAt.purged = 0
		kept.clear()
		touched.clear()
		nothing = true
		// A `store` takes a while to forget; localStorage has already.
		fresh = again || !!store
		sent = null
		seen = {}
		laid = []
		still = []
		start()
		confirmed = base.state
		line.reset()
	}
	return {
		source,
		copies,
		get restored() {
			return restored
		},
		get error() {
			return line.error ?? (unreadable ? blocked : null)
		},
		get unreadable() {
			return unreadable
		},
		get raw() {
			return unreadable ? raw : null
		},
		get unsaved() {
			return unsaved || sending
		},
		ready,
		save() {
			if (answered && !unreadable) unsaved = true
			saveNow()
		},
		flush,
		startAgain() {
			if (!unreadable) return true
			if (unreadable === 'store' || !copies.keepIfRoom({ of: key, why: 'unreadable', value: raw })) return false
			forget(true)
			unsaved = true
			saveNow()
			return true
		},
		async clear() {
			forget()
			leaving?.clear()
			copies.discard()
			try {
				if (!store) return storage?.removeItem(key)
				// A save on its way would put it back.
				removing = line.idle().then(() => store.remove?.(key))
				await removing
			} catch (e) {
				line.fail(e)
			} finally {
				removing = Promise.resolve()
			}
		},
		stop() {
			unsubscribe()
			unask()
			if (heard) window.removeEventListener('storage', heard)
			if (unsaved || sending) leaving?.keep()
			leaving?.stop()
			line.stop()
			channel?.close()
			channel = undefined
		},
	}
}
