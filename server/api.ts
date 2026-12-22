/**
 * What the private copy answers under `/api/`, for someone the Worker has checked (server/worker.ts).
 * Everything is reached by the signed-in person's own email, so one account can't name another's.
 *
 *   GET    /api/me                               who is signed in
 *   GET    /api/workspaces                       the account's workspaces
 *   GET    /api/workspaces/:id                   one, with its size
 *   PUT    /api/workspaces/:id                   puts one on the account, or renames it
 *   DELETE /api/workspaces/:id                   deletes it from the account
 *   GET    /api/workspaces/:id/changes?since=N   what changed after change N
 *   POST   /api/workspaces/:id/changes           a device's changes
 *   GET    /api/workspaces/:id/live              a WebSocket that says when there's something new
 *   POST   /api/workspaces/:id/missing           which files aren't there yet
 *   GET, PUT /api/workspaces/:id/media/:hash     a file, by the hash of its bytes
 */
import { HASH, MOST_FILE, SYNC_VERSION, WORKSPACE_ID, type AccountWorkspace } from '../src/lib/sync/protocol'
import { GONE, say, type ObjectNamespace } from './objects'

type Bucket = {
	get(key: string): Promise<{ body: ReadableStream; size: number } | null>
	put(key: string, body: ArrayBuffer, options: { sha256: string }): Promise<unknown>
	delete(keys: string[]): Promise<void>
	list(options: { prefix: string; cursor?: string }): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>
}
export type ApiEnv = { WORKSPACES?: ObjectNamespace; ACCOUNTS?: ObjectNamespace; MEDIA?: Bucket }

/** The most one push can weigh: a full batch, or one very long text, in bytes. */
const MOST_PUSH = 60_000_000

export async function api(request: Request, env: ApiEnv, email: string): Promise<Response> {
	try {
		return await answer(request, env, email)
	} catch (e) {
		// Cloudflare's free plan: a day's rows or requests are used up, until midnight UTC.
		if (/exceeded allowed|free tier|daily limit/i.test(String((e as Error)?.message))) return say(429, { error: 'Cloudflare’s daily limit is reached.' })
		console.error('A request failed', e)
		return say(500, { error: 'Something went wrong here.' })
	}
}

async function answer(request: Request, env: ApiEnv, email: string): Promise<Response> {
	const url = new URL(request.url)
	// A browser sends its sign-in cookie from any page: only this app's own may change anything or open a connection. The phone app sends no Origin.
	const from = request.headers.get('Origin')
	if (from && from !== url.origin) return say(403, { error: 'Not from this app.' })
	const [, , top, id, what, hash, ...rest] = url.pathname.split('/')
	const { WORKSPACES, ACCOUNTS, MEDIA } = env
	if (top === 'me' && id === undefined) return say(200, { email, sync: !!(WORKSPACES && ACCOUNTS && MEDIA) })
	if (top !== 'workspaces' || rest.length) return say(404, { error: 'Nothing here.' })
	if (!WORKSPACES || !ACCOUNTS || !MEDIA) return say(503, { error: 'This copy isn’t set up to sync (docs/private-copy.md).' })

	const account = ACCOUNTS.get(ACCOUNTS.idFromName(email))
	const inAccount = (method: string, path = '', body?: object) => account.fetch(new Request(`https://account/${path}`, { method, body: body && JSON.stringify(body) }))
	if (id === undefined) return request.method === 'GET' ? inAccount('GET') : say(405, { error: 'Not that way.' })
	if (!WORKSPACE_ID.test(id)) return say(404, { error: 'Nothing here.' })
	const workspace = WORKSPACES.get(WORKSPACES.idFromName(`${email}/${id}`))
	const inWorkspace = (path: string, init?: RequestInit) => workspace.fetch(new Request(`https://workspace/${path}`, init))
	const folder = `${email}/${id}/`

	switch (`${request.method} ${what ?? ''}`) {
		case 'GET ': {
			const info = await inWorkspace('info')
			if (!info.ok) return info
			const { workspaces } = (await (await inAccount('GET', id)).json()) as { workspaces: AccountWorkspace[] }
			return workspaces[0] ? say(200, { ...workspaces[0], ...((await info.json()) as object) }) : GONE()
		}
		case 'PUT ': {
			const w = (await request.json().catch((): null => null)) as Partial<AccountWorkspace> | null
			if (!w || typeof w.name !== 'string' || !w.name.trim() || w.name.length > 200 || !['notes', 'tree'].includes(w.shape ?? '')) return say(400, { error: 'A workspace needs a name.' })
			await inWorkspace('create', { method: 'POST' })
			return inAccount('PUT', id, { name: w.name.trim(), shape: w.shape, version: Number(w.version) || SYNC_VERSION })
		}
		case 'DELETE ': {
			// Off the list last: if this stops halfway, it's still there to be deleted again.
			const gone = await inWorkspace('delete', { method: 'POST' })
			if (!gone.ok && gone.status !== 410) return gone
			for (let cursor: string | undefined; ; ) {
				const page = await MEDIA.list({ prefix: folder, cursor })
				if (page.objects.length) await MEDIA.delete(page.objects.map((o) => o.key))
				if (!page.truncated) break
				cursor = page.cursor
			}
			return inAccount('DELETE', id)
		}
		case 'GET changes':
		case 'GET live':
			if (!device(url)) return say(400, { error: 'Which device?' })
			if (what === 'live' && request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return say(426, { error: 'A WebSocket only.' })
			return workspace.fetch(new Request(`https://workspace/${what}${url.search}`, request))
		case 'POST changes':
		case 'POST missing':
			if (what === 'changes' && !device(url)) return say(400, { error: 'Which device?' })
			if (!(Number(request.headers.get('Content-Length')) <= MOST_PUSH)) return say(413, { error: 'Too much at once.' })
			return workspace.fetch(new Request(`https://workspace/${what}${url.search}`, request))
		case 'GET media': {
			if (!HASH.test(hash ?? '')) break
			const file = await MEDIA.get(folder + hash)
			if (!file) return say(404, { error: 'No such file.' })
			// Only ever bytes to the app, never a page of its own: a file can be HTML.
			return new Response(file.body, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(file.size), 'Content-Disposition': 'attachment', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' } })
		}
		case 'PUT media': {
			if (!HASH.test(hash ?? '')) break
			if (Number(request.headers.get('Content-Length')) > MOST_FILE) return say(413, { error: 'This file is too large to sync.' })
			const there = await inWorkspace('info')
			if (!there.ok) return there
			const bytes = await request.arrayBuffer()
			try {
				// R2 works out the hash itself, and refuses the file if it isn't this one.
				await MEDIA.put(folder + hash, bytes, { sha256: hash })
			} catch (e) {
				console.error('A file wasn’t kept', e)
				return say(422, { error: 'The file didn’t arrive whole.' })
			}
			return inWorkspace(`media?hash=${hash}&size=${bytes.byteLength}`, { method: 'POST' })
		}
	}
	return say(404, { error: 'Nothing here.' })
}

const device = (url: URL) => WORKSPACE_ID.test(url.searchParams.get('device') ?? '')
