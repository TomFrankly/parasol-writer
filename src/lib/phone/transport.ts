/**
 * Sync's requests in the phone app: iOS makes them, with the sign-in it keeps (ios/App/App/Account.swift).
 * The page never sees a token. A file's bytes cross as base64, which is all the bridge can carry.
 */
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { toBase64 } from '../backup/snapshot'
import { SyncProblem, type Live, type Transport } from '../sync/transport'

type AccountPlugin = {
	request(options: { method: string; path: string; body?: string; data?: string; file?: boolean }): Promise<{ status: number; text?: string; data?: string }>
	openLive(options: { path: string; id: number }): Promise<void>
	sendLive(options: { text: string; id: number }): Promise<void>
	closeLive(options: { id: number }): Promise<void>
	addListener(event: 'live', fn: (e: { id: number; text?: string; closed?: number }) => void): Promise<PluginListenerHandle>
}
const account = registerPlugin<AccountPlugin>('Account')

const fromBase64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

const lines = new Map<number, Live>()
let last = 0
let listening: Promise<unknown> | null = null

export const phoneTransport: Transport = {
	async send({ method, path, body, file }) {
		try {
			const r = await account.request({ method, path, file, ...(typeof body === 'string' ? { body } : body && { data: toBase64(body) }) })
			return { status: r.status, ...(r.data !== undefined ? { bytes: fromBase64(r.data) } : { text: r.text ?? '' }) }
		} catch (e) {
			const { code, message } = e as { code?: string; message: string }
			throw code === 'over' ? new SyncProblem('signin', message) : new SyncProblem('offline', 'Your private copy can’t be reached.')
		}
	},
	live(path, on) {
		const id = ++last
		lines.set(id, on)
		listening ??= account.addListener('live', (e) => {
			const line = lines.get(e.id)
			if (e.text !== undefined) line?.message(e.text)
			else if (lines.delete(e.id)) line?.close(e.closed ?? 1006)
		})
		void listening.then(() => lines.has(id) && account.openLive({ path, id })).catch(() => lines.delete(id) && on.close(1006))
		return {
			send: (text) => void account.sendLive({ text, id }).catch(() => {}),
			close() {
				lines.delete(id)
				void account.closeLive({ id }).catch(() => {})
			},
		}
	},
}
