/**
 * The theme's options, read by both the Vite plugin (vite.config.ts, which writes the boot script that puts the saved
 * theme on the page before it paints) and createTheme (App.svelte). One object, so the two can't disagree: a different
 * `key` in each would boot one theme and then switch to another, a flash on every reload.
 */

/** The start of every key the app saves under (localStorage). Give each app its own. */
export const APP_KEY = 'parasol-writer'

export const THEME = {
	/** Where the theme is saved. */
	key: `${APP_KEY}:theme`,
	/** A first visit's theme, before anything is picked. */
	fallback: 'warmStudioDark' as const,
	/** Also put `.dark` on <html> for a dark theme, so Tailwind's `dark:` classes follow it. */
	darkClass: true,
	/**
	 * What System shows: Warm Studio, light or dark by the device's setting. The phone app starts on
	 * System (its shell saves that choice before a first start, ios/App/App/CapacitorView.swift), so
	 * it opens in the colors of its launch screen, which follows the same setting.
	 */
	system: { light: 'warmStudioLight' as const, dark: 'warmStudioDark' as const },
}

/** Where the look (createLook: layout, tones, backdrop on top of the theme) is saved. */
export const LOOK_KEY = `${APP_KEY}:look`
