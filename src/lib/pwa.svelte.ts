/**
 * The installed app: the service worker (build/service-worker.ts), the browser's install prompt,
 * and notes opened from Finder or Explorer ("Open with Parasol Writer", the manifest's
 * `file_handlers`, which Chrome and Edge give an installed app).
 *
 * - `installable`: Chrome or Edge offered to install (beforeinstallprompt); `install()` asks.
 * - `updateReady`: a new build is installed and waiting; `update()` lets it take over and reloads.
 * - `onFiles(open)`: files the app was launched with (launchQueue) go to `open`.
 *
 * In dev (`vite`) there's no service worker, so changes show at once.
 */

import { whenFirstContent } from '@parasolui/ui/host'

/** Chrome's install prompt event (not in TypeScript's DOM types). */
type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
/** The File Handling API's queue (not in TypeScript's DOM types). */
type LaunchQueue = { setConsumer(consumer: (params: { files: readonly FileSystemHandle[] }) => void): void }

class Pwa {
	installable = $state(false)
	installed = $state(false)
	updateReady = $state(false)
	private prompt: InstallPrompt | null = null
	private reg: ServiceWorkerRegistration | null = null
	private started = false

	/** Registers the worker and listens for the install prompt. Once, from the app's shell. */
	start({ worker = import.meta.env.PROD }: { worker?: boolean } = {}) {
		if (this.started) return
		this.started = true
		this.installed = matchMedia('(display-mode: standalone)').matches
		addEventListener('beforeinstallprompt', (e) => {
			e.preventDefault()
			this.prompt = e as InstallPrompt
			this.installable = true
		})
		addEventListener('appinstalled', () => {
			this.prompt = null
			this.installable = false
			this.installed = true
		})
		// Once the first note has drawn: installing caches the whole app (several MB), which
		// shouldn't share the network with what the first visit is waiting on.
		if (worker && 'serviceWorker' in navigator) whenFirstContent(() => void this.register())
	}

	private async register() {
		const reg = await navigator.serviceWorker.register('/sw.js').catch((): null => null)
		if (!reg) return
		this.reg = reg
		// A worker already waiting (installed while the app was closed) shows at once.
		if (reg.waiting && navigator.serviceWorker.controller) this.updateReady = true
		reg.addEventListener('updatefound', () => {
			const next = reg.installing
			next?.addEventListener('statechange', () => {
				// With no controller this is the first install: nothing to update from.
				if (next.state === 'installed' && navigator.serviceWorker.controller) this.updateReady = true
			})
		})
		// Looked for when the window comes back, and every hour while it stays open.
		const check = (): void => void reg.update().catch(() => {})
		setInterval(check, 60 * 60_000)
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') check()
		})
	}

	/** Lets the waiting build take over, then reloads into it. */
	update() {
		const waiting = this.reg?.waiting
		if (!waiting) return location.reload()
		navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
		waiting.postMessage('skip-waiting')
	}

	/** Shows the browser's own install dialog. */
	async install() {
		const p = this.prompt
		if (!p) return
		await p.prompt()
		const { outcome } = await p.userChoice
		this.prompt = null
		this.installable = false
		if (outcome === 'accepted') this.installed = true
	}

	/** Files the app was opened with (Open With, or dropped on its icon), as they arrive. */
	onFiles(open: (files: FileSystemFileHandle[]) => void) {
		const queue = (window as unknown as { launchQueue?: LaunchQueue }).launchQueue
		queue?.setConsumer(({ files }) => {
			const notes = files.filter((f): f is FileSystemFileHandle => f.kind === 'file')
			if (notes.length) open(notes)
		})
	}
}

export const pwa = new Pwa()
