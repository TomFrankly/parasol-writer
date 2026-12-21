// The theme's options: a browser starts in Warm Studio Dark, and System (where the phone app
// starts) shows Warm Studio, light or dark by the device's setting, from the first frame.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { themeBootScript } from '@parasolui/ui/theme-boot'
import { createTheme } from '@parasolui/ui/theme'
import { THEME } from './theme-options'

/** Runs the page's boot script with `saved` in storage on a device set to dark or light; the classes it puts on <html>. */
function boot(saved: string | null, dark: boolean) {
	const classes = new Set<string>()
	const style: Record<string, string> = {}
	vi.stubGlobal('document', {
		documentElement: { classList: { add: (c: string): void => void classes.add(c) }, style, setAttribute(): void {} },
		getElementById: (): null => null,
	})
	vi.stubGlobal('localStorage', { getItem: (key: string) => (key === THEME.key ? saved : null) })
	vi.stubGlobal('matchMedia', () => ({ matches: dark }))
	new Function(themeBootScript({ ...THEME, pageColors: true }))()
	return { classes: [...classes], background: style.backgroundColor }
}

afterEach(() => void vi.unstubAllGlobals())

describe('the theme at start', () => {
	it('is Warm Studio Dark when nothing is saved, whatever the device is set to', () => {
		expect(boot(null, false).classes).toContain('parasol-warmStudioDark')
		expect(boot(null, true).classes).toContain('parasol-warmStudioDark')
	})

	it('on System is Warm Studio, light or dark by the device, with the page painted in it', () => {
		const system = JSON.stringify({ choice: 'system' })
		const light = boot(system, false)
		const dark = boot(system, true)
		expect(light.classes).toEqual(expect.arrayContaining(['parasol-warmStudioLight', 'light-mode']))
		expect(dark.classes).toEqual(expect.arrayContaining(['parasol-warmStudioDark', 'dark-mode', 'dark']))
		// The launch screen's two colors (ios/App/App/Assets.xcassets/LaunchBackground.colorset).
		expect(light.background).toBe('#fbfaf7')
		expect(dark.background).toBe('#141310')
	})

	it('keeps a picked theme', () => {
		expect(boot(JSON.stringify({ choice: 'nordDark' }), false).classes).toContain('parasol-nordDark')
	})

	it('shows the same themes once the app runs', () => {
		const theme = createTheme(THEME)
		expect(theme.shown).toBe('warmStudioDark')
		theme.set('system')
		expect(theme.shown).toBe('warmStudioLight')
	})
})
