/**
 * The phone app: the same web app inside a native shell (Capacitor; see docs/mobile-app.md).
 * In a browser none of this runs.
 */
type Shell = { isNativePlatform?: () => boolean }

/** Whether this is the phone app, not a browser tab or the installed web app. */
export const isNativeApp = () => (globalThis as { Capacitor?: Shell }).Capacitor?.isNativePlatform?.() === true

/** Set up the shell: the editor has its own bar above the keyboard, so iOS's (the arrows and tick) is hidden. */
export async function startNativeApp() {
	if (!isNativeApp()) return
	try {
		const { Keyboard } = await import('@capacitor/keyboard')
		await Keyboard.setAccessoryBarVisible({ isVisible: false })
	} catch (e) {
		console.warn('The keyboard could not be set up', e)
	}
}
