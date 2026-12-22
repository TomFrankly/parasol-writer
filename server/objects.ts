/**
 * The private copy's two kinds of Durable Object, each with a SQLite database of its own: one per
 * workspace (its items, and a live connection to each device that has it open), and one per account
 * (the list of its workspaces). Only the Worker can reach them, after it has checked who is asking.
 */
import type { AccountWorkspace, Change, WorkspaceInfo } from '../src/lib/sync/protocol'
import { HASH } from '../src/lib/sync/protocol'
import { BadChange, VaultLog, type Storage } from './vault-log'

export type ObjectNamespace = { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } }
type State = {
	id: { toString(): string }
	storage: Storage & { sql: { databaseSize: number }; deleteAll(): Promise<void> }
	acceptWebSocket(socket: WebSocket, tags?: string[]): void
	getWebSockets(tag?: string): WebSocket[]
	getTags(socket: WebSocket): string[]
	setWebSocketAutoResponse(pair: unknown): void
}
declare const WebSocketPair: { new (): { 0: WebSocket; 1: WebSocket } }
declare const WebSocketRequestResponsePair: { new (ask: string, answer: string): unknown }

export const say = (status: number, body: object) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
export const GONE = () => say(410, { error: 'This workspace isn’t on the account.' })

/** One workspace. */
export class WorkspaceObject {
	private log: VaultLog
	constructor(private state: State) {
		this.log = new VaultLog(state.storage)
		// Answered without waking the object, so an open connection costs nothing while nothing happens.
		state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
	}

	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url)
		const device = url.searchParams.get('device') ?? ''
		if (url.pathname === '/create') {
			this.log.create()
			return say(200, {})
		}
		if (!this.log.exists()) return GONE()
		switch (`${request.method} ${url.pathname}`) {
			case 'POST /delete': {
				for (const s of this.state.getWebSockets()) s.close(4410, 'Deleted')
				await this.state.storage.deleteAll()
				return say(200, {})
			}
			case 'GET /info':
				return say(200, { seq: this.log.seq(), size: this.state.storage.sql.databaseSize, ...this.log.media(), object: this.state.id.toString() } satisfies Omit<WorkspaceInfo, keyof AccountWorkspace>)
			case 'GET /changes':
				return say(200, this.log.pull(device, Number(url.searchParams.get('since')) || 0, url.searchParams.has('whole')))
			case 'POST /changes': {
				const { changes } = (await request.json()) as { changes: Change[] }
				const before = this.log.seq()
				try {
					const out = this.log.push(device, changes)
					if (out.seq !== before) this.tell(device, out.seq)
					return say(200, out)
				} catch (e) {
					if (e instanceof BadChange) return say(400, { error: e.message })
					throw e
				}
			}
			case 'POST /missing': {
				const { hashes } = (await request.json()) as { hashes: string[] }
				return say(200, { missing: this.log.missing(hashes.filter((h) => typeof h === 'string' && HASH.test(h)).slice(0, 1000)) })
			}
			case 'POST /media': {
				this.log.addMedia(url.searchParams.get('hash')!, Number(url.searchParams.get('size')))
				return say(200, {})
			}
			case 'GET /live': {
				const { 0: theirs, 1: ours } = new WebSocketPair()
				this.state.acceptWebSocket(ours, [device])
				ours.send(JSON.stringify({ seq: this.log.seq() }))
				return new Response(null, { status: 101, webSocket: theirs } as ResponseInit)
			}
		}
		return say(404, { error: 'Nothing here.' })
	}

	/** Every other device with the workspace open hears there's something new: it asks for it itself. */
	private tell(by: string, seq: number) {
		for (const s of this.state.getWebSockets()) {
			if (this.state.getTags(s).includes(by)) continue
			try {
				s.send(JSON.stringify({ seq }))
			} catch {
				// It's closing: it asks when it's back.
			}
		}
	}
	webSocketMessage() {}
	webSocketClose(socket: WebSocket, code: number) {
		try {
			socket.close(code === 1005 || code === 1006 ? 1000 : code)
		} catch {
			// Closed already.
		}
	}
}

/** One account: which workspaces it has. */
export class AccountObject {
	constructor(private state: State) {
		state.storage.sql.exec('CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, shape TEXT NOT NULL, version INTEGER NOT NULL, created INTEGER NOT NULL) WITHOUT ROWID')
	}
	async fetch(request: Request): Promise<Response> {
		const id = new URL(request.url).pathname.slice(1)
		const sql = this.state.storage.sql
		if (request.method === 'GET') {
			const all = sql.exec('SELECT id, name, shape, version, created FROM workspaces ORDER BY created').toArray() as AccountWorkspace[]
			return say(200, { workspaces: id ? all.filter((w) => w.id === id) : all })
		}
		if (request.method === 'DELETE') sql.exec('DELETE FROM workspaces WHERE id = ?', id)
		else {
			const w = (await request.json()) as AccountWorkspace
			sql.exec('INSERT INTO workspaces (id, name, shape, version, created) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (id) DO UPDATE SET name = ?2, version = max(version, ?4)', id, w.name, w.shape, w.version, Date.now())
		}
		return say(200, {})
	}
}
