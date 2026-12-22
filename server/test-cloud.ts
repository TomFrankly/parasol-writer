/** The private copy's own code (api.ts, objects.ts) in Node, for tests: SQLite in memory for each Durable Object, and a Map for R2. */
import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import { api, type ApiEnv } from './api'
import { nodeStorage } from './node-storage'
import { AccountObject, WorkspaceObject } from './objects'

type Line = { message(text: string): void; close(code: number): void }
type Socket = { device: string; send(text: string): void; close(code: number): void }

const sha256 = async (bytes: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource))].map((b) => b.toString(16).padStart(2, '0')).join('')

export class TestCloud {
	/** R2: every file, by its key. */
	files = new Map<string, Uint8Array>()
	private objects = new Map<string, WorkspaceObject | AccountObject>()
	private sockets = new Map<string, Socket[]>()
	private env: ApiEnv

	constructor(
		private sqlite3: Sqlite3Static,
		readonly email = 'me@example.com',
	) {
		;(globalThis as Record<string, unknown>).WebSocketRequestResponsePair ??= class {}
		const files = this.files
		this.env = {
			WORKSPACES: this.space(WorkspaceObject),
			ACCOUNTS: this.space(AccountObject),
			MEDIA: {
				get: async (key: string) => (files.has(key) ? { body: new Blob([files.get(key)! as BlobPart]).stream(), size: files.get(key)!.length } : null),
				put: async (key: string, body: ArrayBuffer, o: { sha256: string }): Promise<void> => {
					const bytes = new Uint8Array(body)
					if ((await sha256(bytes)) !== o.sha256) throw new Error('The hash isn’t the one it said')
					files.set(key, bytes)
				},
				delete: async (keys: string[]): Promise<void> => keys.forEach((k) => files.delete(k)),
				list: async ({ prefix }: { prefix: string }) => ({ objects: [...files.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }),
			},
		}
	}
	private space(Kind: typeof WorkspaceObject | typeof AccountObject) {
		return {
			idFromName: (name: string): unknown => name,
			get: (id: unknown): WorkspaceObject | AccountObject => {
				const name = String(id)
				const have = this.objects.get(name)
				if (have) return have
				const db = new this.sqlite3.oo1.DB(':memory:', 'c')
				const { sql, transactionSync } = nodeStorage(db)
				const made = new Kind({
					id: { toString: () => `object-${name}` },
					storage: {
						sql: { exec: sql.exec, databaseSize: 4096 },
						transactionSync,
						deleteAll: async (): Promise<void> => {
							for (const t of db.selectValues("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'") as string[]) db.exec(`DROP TABLE "${t}"`)
						},
					},
					acceptWebSocket() {},
					getWebSockets: () => (this.sockets.get(name) ?? []) as unknown as WebSocket[],
					getTags: (s) => [(s as unknown as Socket).device],
					setWebSocketAutoResponse() {},
				})
				this.objects.set(name, made)
				return made
			},
		}
	}
	/** A request to `/api/<path>`, from someone signed in. */
	ask(method: string, path: string, body?: string | Uint8Array): Promise<Response> {
		const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body
		return api(new Request(`https://copy.example.com/api/${path}`, { method, ...(bytes && { body: bytes as BodyInit, headers: { 'Content-Length': String(bytes.length) } }) }), this.env, this.email)
	}
	/** A live connection to `/api/workspaces/<id>/live?device=…`. */
	connect(path: string, on: Line): { send(text: string): void; close(): void } {
		const url = new URL(path, 'https://copy.example.com/api/')
		const name = `${this.email}/${url.pathname.split('/')[3]}`
		const all = () => this.sockets.get(name) ?? []
		const socket: Socket = { device: url.searchParams.get('device')!, send: on.message, close: on.close }
		this.sockets.set(name, [...all(), socket])
		on.message('{"seq":0}')
		return { send: (text) => text === 'ping' && on.message('pong'), close: () => void this.sockets.set(name, all().filter((s) => s !== socket)) }
	}
}
