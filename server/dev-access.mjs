/**
 * A stand-in for Cloudflare Access, to try the private copy and the phone's sign-in on this Mac:
 * the same questions and answers as Managed OAuth, with a page that has one button. It passes each
 * request on to `wrangler dev` with a token signed as Access signs its own. Never for a real address.
 * A browser is signed in by opening http://localhost:5495/cdn-cgi/access/sign-in.
 *
 *   node server/dev-access.mjs            listens on 5495, passes on to 5496, access tokens last 20 s
 *   wrangler dev -c wrangler.private.example.jsonc --port 5496 --var ACCESS_TEAM:http://localhost:5495 --var ACCESS_AUD:dev
 */
import { createServer, request as ask } from 'node:http'
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto'

const PORT = 5495
const BEHIND = 5496
const HERE = `http://localhost:${PORT}`
const LASTS = Number(process.env.LASTS ?? 20)
const EMAIL = 'me@example.com'
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const clients = new Map()
const codes = new Map()
const access = new Map()
const refresh = new Map()

const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
function assertion() {
	const now = Math.floor(Date.now() / 1000)
	const text = `${part({ alg: 'RS256', kid: 'dev' })}.${part({ iss: HERE, aud: ['dev'], iat: now, nbf: now, exp: now + 60, email: EMAIL })}`
	return `${text}.${sign('sha256', Buffer.from(text), privateKey).toString('base64url')}`
}
const json = (res, status, body, headers = {}) => res.writeHead(status, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(body))
const read = async (req) => {
	let body = ''
	for await (const some of req) body += some
	return body
}
/** A browser's sign-in: opening this address signs it in, as Access's own page does with a cookie. */
const BROWSER = '/cdn-cgi/access/sign-in'
const signedIn = (req) => /(^|; )CF_Authorization=dev(;|$)/.test(req.headers.cookie ?? '') || (access.get(req.headers.authorization?.replace(/^Bearer /, '')) ?? 0) > Date.now()
function tokens(client) {
	const pair = { access_token: `oauth:${randomUUID()}`, refresh_token: `oauth:${randomUUID()}` }
	access.set(pair.access_token, Date.now() + LASTS * 1000)
	refresh.set(pair.refresh_token, client)
	return { ...pair, token_type: 'bearer', expires_in: LASTS, scope: '', resource: `${HERE}/` }
}
const ABOUT = '/.well-known/cloudflare-access-protected-resource'
const refuse = (url) => ({ 'WWW-Authenticate': `Bearer realm="OAuth", error="invalid_token", resource_metadata="${HERE}${ABOUT}${url.pathname}"` })

const server = createServer(async (req, res) => {
	const url = new URL(req.url, HERE)
	console.log(req.method, url.pathname)
	const at = `${HERE}/cdn-cgi/access`
	if (url.pathname.startsWith(ABOUT)) return json(res, 200, { resource: HERE + url.pathname.slice(ABOUT.length).replace(/\/$/, ''), authorization_servers: [HERE] })
	if (url.pathname === '/.well-known/oauth-authorization-server') return json(res, 200, { issuer: HERE, authorization_endpoint: `${at}/oauth/authorization`, token_endpoint: `${at}/oauth/token`, registration_endpoint: `${at}/oauth/registration`, revocation_endpoint: `${at}/oauth/revoke`, code_challenge_methods_supported: ['S256'] })
	if (url.pathname === '/cdn-cgi/access/certs') return json(res, 200, { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'dev', alg: 'RS256', use: 'sig' }] })
	if (url.pathname === '/cdn-cgi/access/oauth/registration') {
		const client = JSON.parse(await read(req))
		const client_id = randomUUID()
		clients.set(client_id, client.redirect_uris)
		return json(res, 201, { ...client, client_id })
	}
	if (url.pathname === '/cdn-cgi/access/oauth/authorization') {
		const q = Object.fromEntries(url.searchParams)
		if (!clients.get(q.client_id)?.includes(q.redirect_uri) || q.code_challenge_method !== 'S256' || q.resource !== HERE) return json(res, 400, { error: 'invalid_request' })
		const code = randomUUID()
		codes.set(code, q)
		return res.writeHead(200, { 'Content-Type': 'text/html' }).end(`<meta name="viewport" content="width=device-width"><h1>Stand-in for Access</h1><p><a style="font-size:2rem" href="${q.redirect_uri}?code=${code}&state=${encodeURIComponent(q.state ?? '')}">Sign in as ${EMAIL}</a>`)
	}
	if (url.pathname === '/cdn-cgi/access/oauth/token') {
		const q = Object.fromEntries(new URLSearchParams(await read(req)))
		if (q.grant_type === 'refresh_token') {
			if (refresh.get(q.refresh_token) !== q.client_id) return json(res, 400, { error: 'invalid_grant' })
			refresh.delete(q.refresh_token)
			return json(res, 200, tokens(q.client_id))
		}
		const asked = codes.get(q.code)
		codes.delete(q.code)
		if (!asked || asked.client_id !== q.client_id || asked.redirect_uri !== q.redirect_uri || createHash('sha256').update(q.code_verifier).digest('base64url') !== asked.code_challenge) return json(res, 400, { error: 'invalid_grant' })
		return json(res, 200, tokens(q.client_id))
	}
	if (url.pathname === '/cdn-cgi/access/oauth/revoke') {
		refresh.delete(new URLSearchParams(await read(req)).get('token'))
		return json(res, 200, {})
	}
	if (url.pathname === BROWSER) return res.writeHead(302, { Location: '/', 'Set-Cookie': 'CF_Authorization=dev; Path=/; HttpOnly' }).end()
	if (!signedIn(req)) return json(res, 401, { error: 'invalid_token' }, refuse(url))
	req.pipe(
		ask({ port: BEHIND, path: req.url, method: req.method, headers: { ...req.headers, 'cf-access-jwt-assertion': assertion() } }, (from) => {
			res.writeHead(from.statusCode, from.headers)
			from.pipe(res)
		}).on('error', () => json(res, 502, { error: 'Is wrangler dev running?' })),
	)
})
server.on('upgrade', (req, socket) => {
	console.log('WS', req.url, signedIn(req) ? '' : 'refused')
	if (!signedIn(req)) return socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n')
	const on = ask({ port: BEHIND, path: req.url, headers: { ...req.headers, 'cf-access-jwt-assertion': assertion() } })
	on.on('upgrade', (from, behind, head) => {
		socket.write(`HTTP/1.1 101 Switching Protocols\r\n${from.rawHeaders.reduce((all, v, i, raw) => (i % 2 ? all : `${all}${v}: ${raw[i + 1]}\r\n`), '')}\r\n`)
		if (head.length) socket.write(head)
		for (const s of [behind, socket]) s.on('error', () => {})
		behind.pipe(socket).pipe(behind)
	})
	on.on('response', (from) => socket.end(`HTTP/1.1 ${from.statusCode} Refused\r\n\r\n`)).on('error', () => socket.destroy()).end()
})
server.listen(PORT, 'localhost', () => console.log(`Stand-in for Access on ${HERE}, in front of ${BEHIND}`))
