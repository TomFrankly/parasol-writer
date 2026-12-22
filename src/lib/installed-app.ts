/**
 * The installed app, beside the kit's offline copy (`offline` in vite.config.ts, started in App.svelte):
 * notes opened from Finder or Explorer, and clearing what Writer's own service worker saved.
 */

/** The File Handling API's queue (not in TypeScript's DOM types). */
type LaunchQueue = { setConsumer(consumer: (params: { files: readonly FileSystemHandle[] }) => void): void }

/** Files the app was opened with ("Open with Parasol Writer", the manifest's `file_handlers`, which Chrome and Edge give an installed app), as they arrive. */
export function onLaunchFiles(open: (files: FileSystemFileHandle[]) => void) {
	const queue = (window as unknown as { launchQueue?: LaunchQueue }).launchQueue
	queue?.setConsumer(({ files }) => {
		const notes = files.filter((f): f is FileSystemFileHandle => f.kind === 'file')
		if (notes.length) open(notes)
	})
}

/**
 * Writer had a service worker of its own until December 2026; the kit's replaced it at the same address
 * and never touches the old one's saved files (9 MB or so). They go once the kit's worker runs the app:
 * while it still waits, the old one answers from them. A dictionary that was used is asked for again
 * first, so spelling still works offline; with no network the old files stay until the next visit.
 */
export async function clearOldOfflineCopy() {
	if (!('serviceWorker' in navigator) || !('caches' in window)) return
	const old = (await caches.keys()).filter((name) => name.startsWith('parasol-writer-'))
	if (!old.length) return
	const reg = await navigator.serviceWorker.ready
	if (reg.installing || reg.waiting || !navigator.serviceWorker.controller || !(await caches.keys()).some((name) => name.startsWith('parasol-offline:'))) return
	const used = old.includes('parasol-writer-dictionaries') ? await (await caches.open('parasol-writer-dictionaries')).keys() : []
	const again = await Promise.all(used.map((req) => fetch(req.url).then((res) => res.ok, () => false)))
	if (again.every(Boolean)) await Promise.all(old.map((name) => caches.delete(name)))
}
