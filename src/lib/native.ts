/**
 * The phone app: the same web app inside a native shell (Capacitor; see docs/mobile-app.md).
 * In a browser none of this runs.
 */
import { setKeyboardInset } from '@parasolui/editor/keyboard'

type Shell = { isNativePlatform?: () => boolean }

/** Whether this is the phone app, not a browser tab or the installed web app. */
export const isNativeApp = () => (globalThis as { Capacitor?: Shell }).Capacitor?.isNativePlatform?.() === true

/**
 * The shell's keyboard covers the web view without resizing it, and says how tall it is. The app
 * ends at its top edge (`--pw-keyboard`, app.css), the editor's bar sits on it, and the caret is
 * brought back into view.
 */
function followKeyboard() {
	const set = (px: number) => {
		document.documentElement.style.setProperty('--pw-keyboard', `${px}px`)
		setKeyboardInset(px)
	}
	const reveal = () => {
		const node = getSelection()?.focusNode
		const el = node instanceof Element ? node : node?.parentElement
		if (el?.closest('.ProseMirror, input, textarea')) el.scrollIntoView({ block: 'nearest' })
	}
	window.addEventListener('keyboardWillShow', (e) => {
		set((e as Event & { keyboardHeight?: number }).keyboardHeight ?? 0)
		requestAnimationFrame(reveal)
	})
	window.addEventListener('keyboardDidShow', reveal)
	window.addEventListener('keyboardWillHide', () => set(0))
}

/** Set up the shell: the editor has its own bar above the keyboard, so iOS's (the arrows and tick) is hidden. */
export async function startNativeApp() {
	if (!isNativeApp()) return
	followKeyboard()
	try {
		const { Keyboard } = await import('@capacitor/keyboard')
		await Keyboard.setAccessoryBarVisible({ isVisible: false })
	} catch (e) {
		console.warn('The keyboard could not be set up', e)
	}
}
