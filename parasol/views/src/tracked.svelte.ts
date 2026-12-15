/**
 * Makes a source that isn't Svelte state (a store over files, a plain class) redraw the views:
 * every read through the returned source is tied to its `subscribe`, so a change from outside
 * (a CLI wrote the file) reruns whatever read it. A source without `subscribe`, or one whose data
 * is Svelte state already (`reactive`, MemorySource), comes back as is: tying every read to every
 * change would redraw all of a table's values for one edit.
 */
import { createSubscriber } from 'svelte/reactivity'
import type { DataSource } from './core/model'

export function tracked<S extends DataSource>(source: S): S {
	if (!source.subscribe || source.reactive) return source
	const track = createSubscriber((update) => source.subscribe!(() => update()))
	const bound = boundOn(source)
	return new Proxy(source, {
		get(target, prop) {
			track()
			// Read on the source itself (not the proxy), so its private fields and getters work.
			return bound(Reflect.get(target, prop, target))
		},
	})
}

/**
 * A wrapper's way to hand out the source's methods bound to it: each method bound once and kept, not
 * bound again on every read (a view reads `cell` once per value it draws). A method set anew on the
 * source is a new function and gets its own.
 */
export function boundOn(target: object): (v: unknown) => unknown {
	const made = new WeakMap<(...a: never[]) => unknown, unknown>()
	return (v) => {
		if (typeof v !== 'function') return v
		let b = made.get(v as (...a: never[]) => unknown)
		if (!b) made.set(v as (...a: never[]) => unknown, (b = v.bind(target)))
		return b
	}
}
