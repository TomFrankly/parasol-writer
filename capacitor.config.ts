import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The phone app: the built web app (dist/) in a native shell. `appId` is a placeholder; to build
 * under your own name, set CAPACITOR_APP_ID (and your team in Xcode) rather than changing it here.
 */
const config: CapacitorConfig = {
	appId: process.env.CAPACITOR_APP_ID ?? 'com.example.parasolwriter',
	appName: 'Parasol Writer',
	webDir: 'dist',
	// Not right yet: with the keyboard plugin the page no longer slides up under the status bar, but the
	// keyboard covers the line being typed (docs/mobile-app.md, "Open").
	plugins: { Keyboard: { resize: 'native' } },
}

export default config
