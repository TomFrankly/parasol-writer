// What Focus Mode put away, kept while it's on. The sidebar and the panes save whether they're
// open, so a window reloaded or closed in Focus Mode would otherwise come back with them all shut
// and nothing to say why. A reload goes back into Focus Mode (sessionStorage, this tab's); any
// other start has the panes as they were before it (localStorage).

type Kept<T> = { was: T; reloaded: boolean }

export function keepPanes(key: string, was: unknown) {
	const json = JSON.stringify(was)
	for (const store of stores()) {
		try {
			store.setItem(key, json)
		} catch {
			// Remembering the panes is a convenience.
		}
	}
}

export function forgetPanes(key: string) {
	for (const store of stores()) store.removeItem(key)
}

/** What was kept, once: Focus Mode keeps it again as it comes back on. */
export function takePanes<T extends object>(key: string): Kept<T> | null {
	const [tab, all] = stores().map((s) => s.getItem(key))
	forgetPanes(key)
	try {
		const was: unknown = JSON.parse(tab ?? all ?? 'null')
		return was && typeof was === 'object' ? { was: was as T, reloaded: !!tab } : null
	} catch {
		return null
	}
}

function stores(): Storage[] {
	try {
		return [sessionStorage, localStorage]
	} catch {
		return []
	}
}
