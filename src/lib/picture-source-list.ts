/**
 * The app's picture sources for a build's env: Wikimedia Commons, then Unsplash when the build has
 * an Unsplash Access Key (VITE_UNSPLASH_ACCESS_KEY; its links name the app as
 * VITE_UNSPLASH_APP_NAME). Without a key Unsplash isn't listed at all, so no one is asked for one.
 *
 * Unsplash is Writer's own addition to the kit's source: its terms ask that each photo shown in the
 * picker credit its photographer and Unsplash, so its cards carry that credit (`credits: 'cards'`).
 * A photo set as a cover or background is shown without it, as Notion does.
 */
import type { Source } from '@parasolui/sources'
import { commons } from '@parasolui/sources/commons'
import { unsplashSource } from '@parasolui/sources/unsplash'

/** The app's name on Unsplash (its links' `utm_source`) when the build doesn't name one. */
export const UNSPLASH_APP_NAME = 'parasol_writer'

export type PictureEnv = { VITE_UNSPLASH_ACCESS_KEY?: string; VITE_UNSPLASH_APP_NAME?: string }

/** The sources, in the rail's order, and the key Unsplash uses ('' when it isn't listed). */
export function pictureSourcesFor(env: PictureEnv): { sources: Source[]; unsplashKey: string } {
	const key = env.VITE_UNSPLASH_ACCESS_KEY?.trim() ?? ''
	if (!key) return { sources: [commons], unsplashKey: '' }
	const app = env.VITE_UNSPLASH_APP_NAME?.trim() || UNSPLASH_APP_NAME
	const unsplash: Source = { ...unsplashSource(app), credits: 'cards', home: `https://unsplash.com/?utm_source=${encodeURIComponent(app)}&utm_medium=referral` }
	return { sources: [commons, unsplash], unsplashKey: key }
}
