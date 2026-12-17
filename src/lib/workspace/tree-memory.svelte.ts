/**
 * The folder tree as it was left: which folders are open, and how far the sidebar is scrolled, kept
 * across visits (a reload keeps the open path, as VS Code's and Obsidian's trees do).
 */
import { APP_KEY } from '../../theme-options'
import type { Workspace } from './workspace.svelte'

const OPEN_KEY = `${APP_KEY}:open-folders`
const SCROLL_KEY = `${APP_KEY}:sidebar-scroll`
/** At most this many open folders are kept (the newest win). */
const MAX = 2000

function read<T>(key: string, fallback: T): T {
	try {
		const v: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
		return (v ?? fallback) as T
	} catch {
		return fallback
	}
}
function write(key: string, value: unknown) {
	try {
		localStorage.setItem(key, JSON.stringify(value))
	} catch {
		// Private mode, or full: it lasts the session.
	}
}

/** Opens the folders open last time, then keeps every change. Call once, before the roots are read. */
export function keepOpenFolders(ws: Workspace) {
	const saved = read<Record<string, boolean>>(OPEN_KEY, {})
	if (saved && typeof saved === 'object') ws.open = { ...saved, ...ws.open }
	let timer: ReturnType<typeof setTimeout> | undefined
	$effect.root(() => {
		$effect(() => {
			// Closed folders are kept too: a root closed by hand stays closed (a new root opens on its own).
			const entries = Object.entries(ws.open).slice(-MAX)
			clearTimeout(timer)
			timer = setTimeout(() => write(OPEN_KEY, Object.fromEntries(entries)), 200)
		})
	})
}

/** The sidebar's scroll, kept as it moves and put back once `ready()` says the tree has drawn. */
export function keepScroll(ready: () => boolean) {
	return (box: HTMLElement) => {
		const scroller = box.closest<HTMLElement>('.parasol-sidebar-body')
		if (!scroller) return
		const want = read<number>(SCROLL_KEY, 0)
		let restored = !(want > 0)
		let timer: ReturnType<typeof setTimeout> | undefined
		const onScroll = () => {
			if (!restored) return
			clearTimeout(timer)
			timer = setTimeout(() => write(SCROLL_KEY, Math.round(scroller.scrollTop)), 150)
		}
		scroller.addEventListener('scroll', onScroll, { passive: true })
		// Put back once the tree is in; a few tries while its folders' files come in and it grows.
		let tries = 0
		const tryRestore = () => {
			if (restored) return
			if (ready()) {
				scroller.scrollTop = want
				if (Math.abs(scroller.scrollTop - want) < 2 || ++tries > 20) restored = true
			}
			if (!restored) setTimeout(tryRestore, 100)
		}
		tryRestore()
		return () => {
			scroller.removeEventListener('scroll', onScroll)
			clearTimeout(timer)
		}
	}
}
