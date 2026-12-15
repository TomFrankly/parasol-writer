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
 * `version` is the shape of what's saved. Saved data of another version goes to `migrate(saved,
 * from)`, which returns it in this version's shape, or null to start from the seed (no `migrate`:
 * start from the seed). Data saved before there was a version (or by other code) comes as `from` 0.
 *
 * Storage that's missing, blocked or throws (a private window, a full quota, bad JSON) never
 * breaks the source: it starts from the seed, keeps working in memory, and `error` says why.
 *
 * `store` keeps it somewhere else instead: a file or a database through your app's own code (an
 * Electron app's main process over IPC, a server). It answers later, so the source shows the seed
 * until `ready`; an edit made before then wins over what the store had. Saves wait for a quiet
 * moment (`saveAfter`), so typing in a page doesn't send every key.
 *
 *   const { source, ready } = persistSource(new MemorySource(FIELDS, []), {
 *   	key: 'tasks',
 *   	store: { load: (key) => window.api.load(key), save: (key, saved) => window.api.save(key, saved) },
 *   })
 */
import type { Field, Value } from '../core/model'
import type { MemoryRow, MemorySource } from './memory.svelte'

/** What's saved: `fields` only when every field is saved (no `only`). */
export type SavedSource = { fields?: Field[]; rows: MemoryRow[]; bodies?: Record<string, unknown> }

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** Where `store` keeps a source: your app's own code, which may answer later. `saved` is plain JSON. */
export type SourceStore = {
	/** What was saved under `key`, or nothing yet. */
	load(key: string): Promise<unknown> | unknown
	/** Keeps `saved` under `key`. */
	save(key: string, saved: unknown): Promise<void> | void
	/** Forgets what's under `key` (for `clear`). */
	remove?(key: string): Promise<void> | void
}

export type PersistOptions = {
	/** The storage key. Give it the app's prefix (`pokedex:journal`). */
	key: string
	/** The shape of what's saved; bump it when that changes. Defaults to 1. */
	version?: number
	/** Turns saved data of version `from` (0: saved without a version) into this version's shape; null drops it. */
	migrate?: (saved: unknown, from: number) => SavedSource | null
	/** Save only these fields' values, over the seed's rows (by id). Missing: save everything. */
	only?: string[]
	/** Where to keep it; defaults to localStorage. null keeps nothing. */
	storage?: StorageLike | null
	/** Keep it in your app's own store instead of `storage` (a file, SQLite over IPC, a server). */
	store?: SourceStore
	/** With `store`: how long (ms) after the last change it's sent. 300 unless given. */
	saveAfter?: number
	/** Called when saving starts failing (and again if it fails after working once more). */
	onError?: (error: unknown) => void
}

export type PersistedSource<S extends MemorySource> = {
	source: S
	/** Whether saved data replaced the seed. */
	readonly restored: boolean
	/** Settles once saved data is back (at once without `store`). */
	ready: Promise<void>
	/** The last failure to read or save, or null while storage works. */
	readonly error: unknown
	/** Saves now (each change already does). */
	save(): void
	/** Forgets what's saved; the source keeps its data, and the next change saves again. */
	clear(): void
	/** Stops saving. */
	stop(): void
}

type Stored = SavedSource & { v: number }

const isSaved = (v: unknown): v is SavedSource => !!v && typeof v === 'object' && Array.isArray((v as SavedSource).rows)

export function persistSource<S extends MemorySource>(source: S, options: PersistOptions): PersistedSource<S> {
	const { key, version = 1, migrate, only, onError, store, saveAfter = 300 } = options
	let error: unknown = null
	let restored = false
	let failing = false
	let storage: StorageLike | null = null
	try {
		// Reading localStorage itself throws where the browser blocks it.
		storage = store ? null : options.storage === undefined ? (globalThis.localStorage ?? null) : options.storage
	} catch (e) {
		error = e
	}

	const read = (): SavedSource | null => {
		const raw = storage?.getItem(key)
		return raw == null ? null : shaped(JSON.parse(raw))
	}
	/** Saved data in this version's shape, or null. */
	const shaped = (parsed: unknown): SavedSource | null => {
		if (parsed == null) return null
		const from = parsed && typeof parsed === 'object' && typeof (parsed as Stored).v === 'number' ? (parsed as Stored).v : 0
		const saved = from === version ? parsed : migrate ? migrate(parsed, from) : null
		return isSaved(saved) ? saved : null
	}

	// With `only`: the saved values by row id. Rows that arrive later (a fetch that lands after this
	// call, `source.load(rows)`) get them too, and a row not loaded yet keeps its saved values, so a
	// save before the fetch lands never drops them.
	const kept = new Map<string, Record<string, Value>>()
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

	/** Puts saved data in place of the seed. */
	const apply = (saved: SavedSource) => {
		if (only) {
			for (const r of saved.rows) kept.set(r.id, r.values)
			source.load($state.snapshot(source.data) as MemoryRow[])
		} else source.load(saved.rows, saved.fields)
		if (saved.bodies) source.bodies = saved.bodies
		restored = true
	}
	try {
		const saved = read()
		if (saved) apply(saved)
	} catch (e) {
		// Unreadable: start from the seed. The next save writes over it.
		error = e
	}

	const failed = (e: unknown) => {
		// Full or blocked: the change holds for this visit only.
		if (!failing) onError?.(e)
		failing = true
		error = e
	}
	const worked = () => {
		error = null
		failing = false
	}

	/** With `store`: whether it has answered, and whether something changed here before it did. */
	let answered = !store
	let changedEarly = false
	let applying = false
	let timer: ReturnType<typeof setTimeout> | undefined
	const ready: Promise<void> = store
		? Promise.resolve()
				.then(() => store.load(key))
				.then(
					(raw) => {
						const saved = shaped(raw)
						// An edit made while the store was answering wins: it's saved over what the store had.
						if (saved && !changedEarly) {
							applying = true
							try {
								apply(saved)
							} finally {
								applying = false
							}
						}
					},
					(e) => {
						// The store couldn't answer: the seed stays, and saves still go to it.
						error = e
					},
				)
				.then(() => {
					answered = true
					if (changedEarly) save()
				})
		: Promise.resolve()

	const changed = () => {
		if (applying) return
		if (!answered) {
			changedEarly = true
			return
		}
		if (!store) return save()
		clearTimeout(timer)
		timer = setTimeout(save, saveAfter)
	}

	const save = () => {
		clearTimeout(timer)
		if (!storage && !(store && answered)) return
		const data = $state.snapshot(source.data)
		let rows = data
		if (only) {
			for (const r of data) {
				const values = Object.fromEntries(only.filter((f) => Object.hasOwn(r.values, f)).map((f) => [f, r.values[f]]))
				if (Object.keys(values).length) kept.set(r.id, values)
				else kept.delete(r.id)
			}
			rows = [...kept].map(([id, values]) => ({ id, values }))
		}
		const bodies = $state.snapshot(source.bodies) as Record<string, unknown>
		const stored: Stored = { v: version, rows, ...(only ? {} : { fields: $state.snapshot(source.fields) as Field[] }), ...(Object.keys(bodies).length ? { bodies } : {}) }
		if (store) {
			Promise.resolve()
				.then(() => store.save(key, stored))
				.then(worked, failed)
			return
		}
		try {
			storage!.setItem(key, JSON.stringify(stored))
			worked()
		} catch (e) {
			failed(e)
		}
	}

	const unsubscribe = source.subscribe(changed)
	const stop = () => {
		clearTimeout(timer)
		unsubscribe()
	}
	return {
		source,
		get restored() {
			return restored
		},
		get error() {
			return error
		},
		ready,
		save,
		clear() {
			clearTimeout(timer)
			if (store) {
				Promise.resolve()
					.then(() => store.remove?.(key))
					.catch((e) => (error = e))
				return
			}
			try {
				storage?.removeItem(key)
			} catch (e) {
				error = e
			}
		},
		stop,
	}
}
