/**
 * The phone app's start, as the page's half of it (the shell's is ios/App/App/Launch.swift).
 *
 * The page takes about a second to draw after the app's icon is tapped: WebKit starts, the app's
 * code runs, the database opens. So the shell keeps a picture of the app as it is left and shows it
 * over the page at the next cold start, until the page says its first screen is drawn (`launchDrawn`).
 *
 * A picture is only right if that start draws the same screen. A phone starts on the note that was
 * open last, so that is the one screen a picture is kept of: as the app is left the shell asks
 * `window.__pwLaunchState()` (set by `launchScreen`), which answers with the screen's key, or null
 * when the next start will look different (the notes list or home, a sheet or dialog over the note,
 * the keyboard up).
 * How far the note was scrolled is kept with the key, and `launchRestore` puts the note back there,
 * so the page under the picture matches it.
 *
 * In a browser there is no shell, and none of this does anything.
 */
import { APP_KEY } from '../theme-options'

type Shell = { postMessage(message: unknown): void }
type ShellWindow = { webkit?: { messageHandlers?: { pwLaunch?: Shell } }; __pwLaunchState?: () => string | null }
const host = globalThis as unknown as ShellWindow
const shell = (): Shell | undefined => host.webkit?.messageHandlers?.pwLaunch

/** Whether a shell is listening (the phone app). */
export const hasLaunchShell = () => !!shell()

/** Where the screen the app was left on is kept: its key, and how far the note was scrolled. */
const LEFT = `${APP_KEY}:left`
type Left = { key: string; top: number }

/** The part of the open note that scrolls: the nearest box round the editor that does. */
function scroller(): HTMLElement | null {
	for (let el = document.querySelector<HTMLElement>('[data-testid="phone-note"] .ProseMirror')?.parentElement; el; el = el.parentElement) {
		const flow = getComputedStyle(el).overflowY
		if ((flow === 'auto' || flow === 'scroll') && el.scrollHeight > el.clientHeight + 1) return el
	}
	return null
}

/** Something over the note that a cold start won't draw: a dialog, a sheet, the command palette, an open menu. */
const covered = () => !!document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [data-vaul-drawer]')

/**
 * Whether something is being typed in: the keyboard is up then, and the note is laid out in the room
 * above it and scrolled to the caret. A start has no keyboard, so it wouldn't draw the same screen.
 */
function typing(): boolean {
	const at = document.activeElement as HTMLElement | null
	return !!at && (at.isContentEditable || at.tagName === 'INPUT' || at.tagName === 'TEXTAREA')
}

/**
 * Says how to tell which screen is showing: `key` answers with a name for the open note's screen
 * (the workspace and the note), or null when the app is somewhere a cold start won't open on.
 */
export function launchScreen(key: () => string | null): void {
	if (!shell()) return
	host.__pwLaunchState = () => {
		const now = covered() || typing() ? null : key()
		try {
			if (now) localStorage.setItem(LEFT, JSON.stringify({ key: now, top: scroller()?.scrollTop ?? 0 } satisfies Left))
			else localStorage.removeItem(LEFT)
		} catch {
			return null
		}
		return now
	}
}

/** Scrolls the note that has just drawn to where it was left, when it is the note the app was left on. */
export function launchRestore(key: string | null): void {
	if (!shell() || !key) return
	try {
		const left = JSON.parse(localStorage.getItem(LEFT) ?? 'null') as Left | null
		if (left?.key !== key || !(left.top > 0)) return
		const el = scroller()
		if (el) el.scrollTop = left.top
	} catch {
		// Nothing kept, or not as this version keeps it: the note starts at its top.
	}
}

/** Settled once the first screen is painted, or a few seconds in when no one says it is. */
let settle: () => void = () => {}
const settled = new Promise<void>((done) => (settle = done))
if (shell()) setTimeout(settle, 6000)
/**
 * Waits for the first screen to be painted (the phone app; no wait in a browser). For what would
 * hold the page up just then: the first audio player made stops the page for as long as WebKit
 * takes to set up sound, which was 0.6 s in the Simulator, right as the note appeared.
 */
export const afterLaunch = (): Promise<void> => (shell() ? settled : Promise.resolve())

let said = false
/** Tells the shell the first screen is on the page, once it has been painted: the picture over it can go. */
export function launchDrawn(): void {
	if (said || !shell()) return
	said = true
	let done = false
	const say = () => {
		if (done) return
		done = true
		shell()?.postMessage({ drawn: true })
		setTimeout(settle, 300)
	}
	// After the frame that paints it. A page that isn't drawing frames yet still answers, a moment later.
	requestAnimationFrame(() => requestAnimationFrame(say))
	setTimeout(say, 150)
}

/**
 * Runs `then` when the open note's text is on the page, or after `longest` ms if it never is
 * (a note that failed to open): what the first screen waits for when it is a note.
 */
export function whenNoteDrawn(then: () => void, longest = 3000): () => void {
	const there = () => !!document.querySelector('[data-testid="phone-note"] .ProseMirror')
	let over = false
	const finish = () => {
		if (over) return
		over = true
		watch.disconnect()
		clearTimeout(cap)
		then()
	}
	const watch = new MutationObserver(() => there() && finish())
	const cap = setTimeout(finish, longest)
	if (there()) finish()
	else watch.observe(document.body, { childList: true, subtree: true })
	return () => {
		over = true
		watch.disconnect()
		clearTimeout(cap)
	}
}
