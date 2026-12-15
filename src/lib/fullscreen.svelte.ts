/**
 * Full Screen: the whole app on the whole screen, through the browser's Fullscreen API (what
 * Enter Full Screen does in a Mac app), with no browser or window frame left. Esc or the command
 * again leaves it; `on` follows the browser, so leaving by Esc shows too.
 */
class FullScreen {
	on = $state(false)
	readonly can = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen && document.fullscreenEnabled !== false

	constructor() {
		if (typeof document === 'undefined') return
		this.on = !!document.fullscreenElement
		document.addEventListener('fullscreenchange', () => (this.on = !!document.fullscreenElement))
	}

	async toggle() {
		try {
			if (document.fullscreenElement) await document.exitFullscreen()
			else await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
		} catch {
			// Refused (not from a key or click, or the browser doesn't allow it here): nothing changes.
		}
	}
}

export const fullScreen = new FullScreen()
