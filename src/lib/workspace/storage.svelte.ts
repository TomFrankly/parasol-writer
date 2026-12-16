/**
 * Whether the browser keeps the notes it holds (navigator.storage.persist()). Notes kept in the
 * browser (OPFS) are its only copy: unless the site's storage is marked persistent, the browser
 * may clear it when the device runs low on space (Safari also clears a site's storage after a
 * week without a visit, unless the app is on the Home Screen).
 *
 * - `request()` asks the browser to keep it. Call it from the click that chose the browser's
 *   storage: Firefox asks the person, and only from a click.
 * - `check()` reads the answer again (on start, and when Settings shows it).
 * - `kept`: true (kept on this device), false (may be cleared), or null (this browser can't say).
 */
type StorageManagerLike = { persist?: () => Promise<boolean>; persisted?: () => Promise<boolean> }

const manager = (): StorageManagerLike | undefined => (typeof navigator === 'undefined' ? undefined : (navigator.storage as StorageManagerLike | undefined))

class NoteStorage {
	kept = $state<boolean | null>(null)
	/** Whether `request()` has been called this session (for tests and Settings). */
	asked = $state(false)

	/** Asks the browser to keep this site's storage. Starts at once, so it runs inside the click. */
	request(): Promise<boolean | null> {
		const m = manager()
		this.asked = true
		if (!m?.persist) return Promise.resolve((this.kept = null))
		return m.persist().then(
			(ok): boolean => (this.kept = ok),
			(): null => (this.kept = null),
		)
	}

	/** Reads whether the storage is kept, without asking. */
	async check(): Promise<boolean | null> {
		const m = manager()
		if (!m?.persisted) return (this.kept = null)
		try {
			return (this.kept = await m.persisted())
		} catch {
			return (this.kept = null)
		}
	}
}

export const storage = new NoteStorage()

/**
 * Whether this browser can keep notes at all: a private window (Safari's Private Browsing, an
 * ephemeral WebKit session) refuses its storage with an `UnknownError` or `SecurityError`.
 */
export async function canKeepNotes(): Promise<boolean> {
	try {
		if (!navigator.storage?.getDirectory) return false
		await navigator.storage.getDirectory()
		return true
	} catch {
		return false
	}
}
