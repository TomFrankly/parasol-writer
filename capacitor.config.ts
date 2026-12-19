import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The phone app: the built web app (dist/) in a native shell. `appId` is a placeholder; to build
 * under your own name, set CAPACITOR_APP_ID (and your team in Xcode) rather than changing it here.
 */
const config: CapacitorConfig = {
	appId: process.env.CAPACITOR_APP_ID ?? 'com.example.parasolwriter',
	appName: 'Parasol Writer',
	webDir: 'dist',
	// The keyboard covers the web view and the app lays itself out above it (src/lib/native.ts): the
	// plugin's own resizing did nothing on iOS 26, and without the plugin the page slid under the status bar.
	plugins: {
		Keyboard: { resize: 'none' },
		// Takes the row of predicted words off the keyboard. It uses a setting Apple doesn't document
		// (docs/mobile-app.md): set it to false before sending a build to App Review.
		KeyboardToolbar: { hidePredictionRow: true },
	},
}

export default config
