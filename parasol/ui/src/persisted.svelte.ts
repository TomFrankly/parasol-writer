/**
 * A value remembered across visits, in localStorage. Every app kept writing the same read /
 * try / $effect by hand; this is that, once.
 *
 *   const layout = persisted('myapp:layout', { sidebar: 'open' })
 *   layout.current.sidebar = 'rail'      // deep changes save too
 *
 * - `current` is deep reactive state. It is saved (as JSON) whenever it changes.
 * - A saved value is merged over the default when both are plain objects, so a field added in a
 *   later version gets its default. `valid` can reject what was saved.
 * - Storage that throws (private windows, a full quota) is ignored: remembering is a convenience.
 *   Where it isn't (text a person wrote), `onerror` hears each save that failed, to tell them.
 * - It saves for as long as the value is held; `dispose()` stops it (and its `sync`) sooner.
 *
 * Options (the third argument, in place of `valid`):
 * - `store: 'changes'` saves only what differs from the default (for an object, the keys that
 *   differ), so a default changed in a later version reaches everyone who never picked that
 *   setting. A value saved whole by an earlier version is read as before and slimmed on the next
 *   save; the slim form still reads right in an earlier version (it merges over its defaults). Left
 *   out, `'all'`: the whole value, defaults included.
 * - `sync: true` takes a change made in another tab (the `storage` event), so a setting changed in
 *   one tab shows in every open one without a reload.
 * - `onerror(error)` runs when a save throws (a full quota). Left out, a failed save is silent.
 */
export type Persisted<T> = { current: T; dispose(): void }

export type PersistedOptions = {
	/** Rejects what was saved (it reads as the default). */
	valid?: (value: unknown) => boolean
	/** `'changes'`: save only what differs from the default. Left out, `'all'`. */
	store?: 'all' | 'changes'
	/** Take changes made in other tabs. Left out, off. */
	sync?: boolean
	/** A save that failed, with what the storage threw. Left out, failures are silent. */
	onerror?: (error: unknown) => void
}

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function parse<T>(raw: string | null, initial: T, valid?: (value: unknown) => boolean): T {
	try {
		if (raw === null) return initial
		const value = JSON.parse(raw)
		if (valid && !valid(value)) return initial
		if (plain(initial)) return plain(value) ? ({ ...initial, ...value } as T) : initial
		return typeof value === typeof initial ? (value as T) : initial
	} catch {
		return initial
	}
}

function read(key: string): string | null {
	try {
		return localStorage.getItem(key)
	} catch {
		return null
	}
}

export function readPersisted<T>(key: string, initial: T, valid?: (value: unknown) => boolean): T {
	return parse(read(key), initial, valid)
}

/** What `store: 'changes'` saves: null when nothing differs from the default (the key is removed). */
function changes<T>(value: T, initial: T): string | null {
	const json = JSON.stringify(value)
	if (!plain(initial) || !plain(value)) return json === JSON.stringify(initial) ? null : json
	const out: Record<string, unknown> = {}
	for (const [k, v] of Object.entries(value)) if (!Object.hasOwn(initial, k) || JSON.stringify(v) !== JSON.stringify(initial[k])) out[k] = v
	return Object.keys(out).length ? JSON.stringify(out) : null
}

/**
 * Listens for the key in other tabs, holding the persisted value only weakly: the window would
 * otherwise keep every one ever made (one per page opened) for good. Module-level on purpose, so
 * its closure doesn't share persisted()'s scope. Once the value is collected it takes itself off.
 */
function listen(key: string, taker: WeakRef<{ take(raw: string | null): void }>): () => void {
	const heard = (e: StorageEvent) => {
		const t = taker.deref()
		if (!t) return off()
		// `key` null: the other tab cleared all of storage.
		if (e.key === key) t.take(e.newValue)
		else if (e.key === null) t.take(null)
	}
	const off = () => window.removeEventListener('storage', heard)
	window.addEventListener('storage', heard)
	return off
}

export function persisted<T>(key: string, initial: T, options?: PersistedOptions | ((value: unknown) => boolean)): Persisted<T> {
	const { valid, store = 'all', sync = false, onerror } = typeof options === 'function' ? { valid: options } : (options ?? {})
	// A copy: the default stays as it was, to compare against and to start from again.
	const base = $state.snapshot(initial) as T
	let saved = read(key)
	let current = $state<T>(parse(saved, initial, valid))

	// Today's rule, kept: a root per call. Svelte detaches a root from the component it was made in
	// rather than destroying it, so it lives until nothing holds the value (then it's collected with
	// it) or until `dispose`.
	let stop = $effect.root(() => {
		$effect(() => {
			const next = store === 'changes' ? changes(current, base) : JSON.stringify(current)
			if (next === saved) return
			saved = next
			try {
				if (next === null) localStorage.removeItem(key)
				else localStorage.setItem(key, next)
			} catch (error) {
				onerror?.(error)
			}
		})
	})
	const taker = {
		take(raw: string | null) {
			if (raw === saved) return
			saved = raw
			current = parse(raw, $state.snapshot(base) as T, valid)
		},
	}
	const off = sync && typeof window !== 'undefined' ? listen(key, new WeakRef(taker)) : () => {}
	return {
		get current() {
			return current
		},
		set current(value: T) {
			current = value
		},
		dispose() {
			off()
			stop()
			stop = () => {}
			// (Naming it here also keeps it for as long as this value is held: the listener holds it weakly.)
			taker.take = () => {}
		},
	}
}
