/**
 * The private copy of Writer: the same built app, behind Cloudflare Access at an address of your own
 * (docs/private-copy.md). Every request, the app's files too, needs a token this Worker has checked.
 * Sync will live here (docs/sync-plan.md); for now it says who is signed in, and answers on a WebSocket.
 */
import { AccessCheck } from './access'

export type Env = {
	ASSETS: { fetch(request: Request): Promise<Response> }
	/** `name.cloudflareaccess.com` */
	ACCESS_TEAM?: string
	/** The Access application's Audience (AUD) tag. */
	ACCESS_AUD?: string
}
type ServerSocket = WebSocket & { accept(): void }
declare const WebSocketPair: { new (): { 0: WebSocket; 1: ServerSocket } }

const say = (status: number, body: object) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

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
		if (url.pathname === '/api/me') return say(200, { email })
		if (url.pathname === '/api/socket') return socket(request, url)
		if (url.pathname.startsWith('/api/')) return say(404, { error: 'Nothing here.' })
		return env.ASSETS.fetch(request)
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
