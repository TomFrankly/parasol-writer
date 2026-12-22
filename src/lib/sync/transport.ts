/**
 * How the app reaches the private copy (docs/private-copy.md). In a browser the app is on the same
 * address, and its sign-in cookie goes along. The phone app's requests are made by iOS, which has
 * the sign-in (phone/account.ts).
 */
import type { AccountWorkspace, WorkspaceInfo } from './protocol'

/** Why a request didn't work: what sync does next, and says, depends on it. */
export type Trouble = 'offline' | 'signin' | 'gone' | 'limit' | 'failed'
export class SyncProblem extends Error {
	constructor(
		readonly why: Trouble,
		message: string,
	) {
		super(message)
	}
}

/** What a request answered: bytes for a file, else text. */
export type Answer = { status: number; text?: string; bytes?: Uint8Array }
export type Ask = { method: string; path: string; body?: string | Uint8Array; file?: boolean }
export type Live = { message: (text: string) => void; close: (code: number) => void }
export type Transport = {
	/** `path` is what comes after `/api/`. Rejects with a SyncProblem when nothing answered. */
	send(ask: Ask): Promise<Answer>
	/** A live connection. What it gives closes it, without `close` being called. */
	live(path: string, on: Live): { send(text: string): void; close(): void }
}

const SIGN_IN = 'You’re signed out of your private copy.'

export const browserTransport: Transport = {
	async send({ method, path, body, file }) {
		let r: Response
		try {
			// A redirect is Access asking for a sign-in: never followed.
			r = await fetch(`/api/${path}`, { method, redirect: 'manual', cache: 'no-store', ...(body !== undefined && { body: body as BodyInit, headers: { 'Content-Type': typeof body === 'string' ? 'application/json' : 'application/octet-stream' } }) })
			if (r.type === 'opaqueredirect') throw new SyncProblem('signin', `${SIGN_IN} Reload the page to sign in.`)
			return file && r.ok ? { status: r.status, bytes: new Uint8Array(await r.arrayBuffer()) } : { status: r.status, text: await r.text() }
		} catch (e) {
			throw e instanceof SyncProblem ? e : new SyncProblem('offline', 'Your private copy can’t be reached.')
		}
	},
	live(path, on) {
		const socket = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/${path}`)
		let over = false
		socket.onmessage = (e) => typeof e.data === 'string' && on.message(e.data)
		socket.onclose = (e) => !over && ((over = true), on.close(e.code))
		return {
			send: (text) => socket.readyState === WebSocket.OPEN && socket.send(text),
			close() {
				over = true
				socket.close()
			},
		}
	},
}

/** The private copy's requests, over either way of reaching it. */
export class Api {
	constructor(readonly by: Transport) {}

	private async ask(ask: Ask): Promise<Answer> {
		const a = await this.by.send(ask)
		if (a.status >= 200 && a.status < 300) return a
		const said = (() => {
			try {
				return (JSON.parse(a.text ?? '') as { error?: string }).error
			} catch {
				return undefined
			}
		})()
		if (a.status === 401 || a.status === 403 || (a.status >= 300 && a.status < 400)) throw new SyncProblem('signin', SIGN_IN)
		if (a.status === 410) throw new SyncProblem('gone', 'This workspace isn’t on your account any more.')
		if (a.status === 429) throw new SyncProblem('limit', 'Cloudflare’s free plan has reached its limit for today. Sync goes on after midnight UTC.')
		throw new SyncProblem('failed', said ?? `Your private copy answered ${a.status}.`)
	}
	async json<T>(method: string, path: string, body?: object): Promise<T> {
		const { text = '' } = await this.ask({ method, path, ...(body && { body: JSON.stringify(body) }) })
		try {
			return JSON.parse(text) as T
		} catch {
			// The app's own page: this address has no private copy behind it.
			throw new SyncProblem('failed', 'This address isn’t a private copy.')
		}
	}
	async file(path: string): Promise<Uint8Array> {
		return (await this.ask({ method: 'GET', path, file: true })).bytes!
	}
	async putFile(path: string, bytes: Uint8Array): Promise<void> {
		await this.ask({ method: 'PUT', path, body: bytes })
	}
	/** Who is signed in, and whether this copy is set up to sync. */
	me = () => this.json<{ email: string; sync?: boolean }>('GET', 'me')
	workspaces = async () => (await this.json<{ workspaces: AccountWorkspace[] }>('GET', 'workspaces')).workspaces
	workspace = (id: string) => this.json<WorkspaceInfo>('GET', `workspaces/${id}`)
	put = (id: string, w: { name: string; shape: string; version: number }) => this.json('PUT', `workspaces/${id}`, w)
	delete = (id: string) => this.json('DELETE', `workspaces/${id}`)
}
