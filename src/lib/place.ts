/**
 * Where notes are kept, in words. A browser tab and the installed web app keep them "in this
 * browser"; the phone app keeps them on the phone, so it says "on this iPhone" (or "this iPad";
 * "this device" when it can't tell which).
 *
 * It asks the shell itself, as lib/native.ts's isNativeApp does, and imports nothing: the first
 * screen and the workspace's first note use it, before any of the editor's code is in.
 */
type Shell = { isNativePlatform?: () => boolean }

const inApp = () => (globalThis as { Capacitor?: Shell }).Capacitor?.isNativePlatform?.() === true

/** The device's name in the phone app: iPhone, iPad, or "device". An iPad may say it's a Mac, with a touch screen. */
function device(): string {
	const nav = globalThis.navigator
	const agent = nav?.userAgent ?? ''
	if (/iPhone|iPod/.test(agent)) return 'iPhone'
	if (/iPad/.test(agent) || (/Macintosh/.test(agent) && (nav?.maxTouchPoints ?? 0) > 1)) return 'iPad'
	return 'device'
}

/** "this browser", or in the phone app "this iPhone". `title`: in a button's title case, "This Browser". */
export const thisPlace = (title = false) => `${title ? 'This' : 'this'} ${inApp() ? (title && device() === 'device' ? 'Device' : device()) : title ? 'Browser' : 'browser'}`

/** Where notes are kept, after "kept": "in this browser", or in the phone app "on this iPhone". */
export const keptHere = (title = false) => `${inApp() ? 'on' : 'in'} ${thisPlace(title)}`

/** Whether the words are the phone app's: a sentence about what a browser does is said another way there. */
export const onDevice = inApp
