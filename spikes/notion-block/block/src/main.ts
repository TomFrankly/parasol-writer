/**
 * Starts Writer's own app in a Notion block. Notion's side (the SDK, then the Preferences rows) and
 * Writer's code load side by side; on a second visit Writer starts from what this browser kept, and
 * takes in what Notion says when it answers. Which of Writer's modules are swapped is in
 * vite.config.ts.
 */
import './app.css'
import { askToken, tokenNow } from './ask-token'
import { notionBodies } from './bodies'
import { connect, notConnected, outside } from './connection'
import { fakeNotion } from './fake'
import { insideNotion } from './frame'
import { SettingsSync } from './settings-sync'
import type { Bodies, Rows, SettingsStore } from './types'

/** The System theme follows Notion's light or dark, not the computer's: the kit asks the browser, so the browser answers for Notion. */
function followNotion() {
	const dark = Object.assign(new EventTarget(), { matches: false, media: '(prefers-color-scheme: dark)', onchange: null }) as unknown as { matches: boolean } & MediaQueryList
	const real = window.matchMedia.bind(window)
	dark.matches = real(dark.media).matches
	window.matchMedia = (query) => (query === dark.media ? dark : real(query))
	return (on: boolean) => {
		if (dark.matches === on) return
		dark.matches = on
		dark.dispatchEvent(new Event('change'))
	}
}

/** One workspace, of folders and notes. */
localStorage.setItem('parasol-writer:workspaces', JSON.stringify({ current: 'default', list: [{ id: 'default', name: 'Notion', kind: 'database' }] }))

type Notion = { rows: Rows; settings: SettingsStore; bodies?: Bodies }
async function start() {
	const notion: Promise<Notion> = outside ? Promise.resolve(fakeNotion()) : import('./sdk').then((sdk) => (insideNotion(sdk.openUrl, (m) => void import('../../../../src/toaster').then(({ toaster }) => toaster.info(m))), sdk.notion(followNotion())))
	let said = ''
	const lazy: SettingsStore = { load: async () => (await notion).settings.load(), save: async (...a) => (await notion).settings.save(...a) }
	const sync = new SettingsSync(
		lazy,
		localStorage,
		(message) => {
			if (message && message !== said) void import('../../../../src/toaster').then(({ toaster }) => toaster.error(message))
			said = message
		},
		// Writer's settings hear it as a change made in another tab; folders, views and tags go through the vault.
		(key, was, now) => {
			window.dispatchEvent(new StorageEvent('storage', { key, oldValue: was, newValue: now, storageArea: localStorage }))
			void import('./swaps/vault').then(({ open }) => open.vault?.refresh(key))
		},
	)
	const settings = sync.load().then(
		() => sync.follow(),
		(e: Error) => console.error('Preferences couldn’t be read, so changes to them stay in this browser.', e),
	)
	if (!outside && !tokenNow()) await askToken()
	// In Notion's dev shell, “stand-in” as the token has made-up texts under the shell's rows.
	notion.then((n) => connect({ rows: n.rows, bodies: n.bodies ?? (import.meta.env.DEV && tokenNow() === 'stand-in' ? fakeNotion().bodies : notionBodies(tokenNow)) }), notConnected)
	// Writer's parts read their settings as they load, so a first visit has to wait for them.
	if (!sync.known) await settings
	await import('../../../../src/main')
}
start().catch((e: Error) => (document.getElementById('connect')!.textContent = `The block couldn’t start: ${e.message}`))
