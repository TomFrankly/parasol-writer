/**
 * The iPhone and iPad install hint. Safari never offers to install a web app (there's no
 * beforeinstallprompt), so, as other web apps do, Safari that isn't running the installed app
 * shows a small note once: Share, then Add to Home Screen. Closed, it doesn't come back (kept in
 * this browser); Install App in the command bar shows it again.
 *
 * Installing matters more on an iPhone than anywhere: Safari clears a site's storage after a week
 * without a visit, but not an app on the Home Screen.
 */
import { isNativeApp } from './native'
import { toaster } from '../toaster'

const KEY = 'parasol-writer:install-hint'
const ID = 'install-hint'

/** iPhone, iPod or iPad (an iPad reports itself as a Mac, but has touch). */
export function isIos(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator): boolean {
	return /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1)
}

/** Running as the installed app (from the Home Screen). */
export function standalone(): boolean {
	return isNativeApp() || (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches
}

/** Safari on iOS, in a tab: where Add to Home Screen is the way to install. */
export function canAddToHomeScreen(): boolean {
	return typeof navigator !== 'undefined' && isIos() && !standalone()
}

const dismissed = () => {
	try {
		return localStorage.getItem(KEY) === 'dismissed'
	} catch {
		return false
	}
}

/** Shows the hint: once, unless `again` (Install App asked for it). */
export function showInstallHint({ again = false } = {}) {
	if (!canAddToHomeScreen() || (!again && dismissed())) return
	toaster.show({
		id: ID,
		status: 'info',
		title: 'Install Parasol Writer',
		description: 'Tap Share, then Add to Home Screen, so Safari keeps your notes between visits.',
		duration: Infinity,
		onDismiss: () => {
			try {
				localStorage.setItem(KEY, 'dismissed')
			} catch {
				/* a private window: it shows again next time */
			}
		},
	})
}
