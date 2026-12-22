/**
 * The private copy of Writer: the same built app, behind Cloudflare Access at an address of your own
 * (docs/private-copy.md). Every request, the app's files too, needs a token this Worker has checked.
 * What it keeps is under `/api/` (server/api.ts).
 */
import { AccessCheck } from './access'
import { api, type ApiEnv } from './api'
import { say } from './objects'

export { AccountObject, WorkspaceObject } from './objects'

export type Env = ApiEnv & {
	ASSETS: { fetch(request: Request): Promise<Response> }
	/** `name.cloudflareaccess.com` */
	ACCESS_TEAM?: string
	/** The Access application's Audience (AUD) tag. */
	ACCESS_AUD?: string
}
type ServerSocket = WebSocket & { accept(): void }
declare const WebSocketPair: { new (): { 0: WebSocket; 1: ServerSocket } }

/** One per isolate, so Access's keys are asked for once. */
let check: { of: string; access: AccessCheck } | null = null
function accessFor(team: string, aud: string) {
	const of = `${team} ${aud}`
	if (check?.of !== of) check = { of, access: new AccessCheck({ team, aud }) }
	return check.access
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		// Not set up yet: answer nothing, rather than everything.
		if (!env.ACCESS_TEAM || !env.ACCESS_AUD) return say(503, { error: 'Set ACCESS_TEAM and ACCESS_AUD first (docs/private-copy.md).' })
		const email = await accessFor(env.ACCESS_TEAM, env.ACCESS_AUD).email(request.headers.get('Cf-Access-Jwt-Assertion'))
		if (!email) return say(403, { error: 'Not signed in.' })

		const url = new URL(request.url)
		if (url.pathname === '/api/socket') return socket(request, url)
		if (url.pathname.startsWith('/api/')) return api(request, env, email)
		const file = await env.ASSETS.fetch(request)
		if (!file.headers.get('Content-Type')?.includes('text/html')) return file
		// Tells the app it's a private copy, so it offers to sync (sync/sync.svelte.ts). Nothing secret: it only shows a page in Settings.
		const page = new Response(file.body, file)
		page.headers.append('Set-Cookie', 'private-copy=1; Path=/; Max-Age=31536000; Secure; SameSite=Strict')
		return page
	},
}

/** Sends back what it is sent: enough to see that a WebSocket gets through Access, and how long it stays up. */
function socket(request: Request, url: URL): Response {
	if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return say(426, { error: 'A WebSocket only.' })
	// A browser sends its sign-in cookie with a WebSocket from any page: only this app's own pages may open one. The phone app sends no Origin.
	const from = request.headers.get('Origin')
	if (from && from !== url.origin) return say(403, { error: 'Not from this app.' })
	const { 0: theirs, 1: ours } = new WebSocketPair()
	ours.accept()
	ours.addEventListener('message', (e) => ours.send(e.data))
	return new Response(null, { status: 101, webSocket: theirs } as ResponseInit)
}
