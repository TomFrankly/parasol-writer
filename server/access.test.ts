import { beforeAll, describe, expect, test } from 'vitest'
import { AccessCheck } from './access'
import worker from './worker'

const TEAM = 'https://team.cloudflareaccess.com'
const AUD = 'a'.repeat(64)
const NOW = 1_800_000_000_000
const RSA = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }
let ours: CryptoKeyPair, stranger: CryptoKeyPair
beforeAll(async () => {
	ours = (await crypto.subtle.generateKey(RSA, true, ['sign', 'verify'])) as CryptoKeyPair
	stranger = (await crypto.subtle.generateKey(RSA, true, ['sign', 'verify'])) as CryptoKeyPair
})

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
const good = { iss: TEAM, aud: [AUD], exp: NOW / 1000 + 600, nbf: NOW / 1000 - 5, email: 'me@example.com' }
async function sign(claims: object, head: object = { alg: 'RS256', kid: 'one' }, by = ours) {
	const text = `${part(head)}.${part(claims)}`
	return `${text}.${Buffer.from(await crypto.subtle.sign(RSA.name, by.privateKey, new TextEncoder().encode(text))).toString('base64url')}`
}
/** A check whose team answers with our key, by this name. */
function checker(kid = () => 'one') {
	const now = { at: NOW }
	const asked: string[] = []
	const access = new AccessCheck({ team: 'team.cloudflareaccess.com', aud: AUD }, async (url) => (asked.push(url), Response.json({ keys: [{ ...(await crypto.subtle.exportKey('jwk', ours.publicKey)), kid: kid() }] })), () => now.at)
	return { access, asked, now }
}

describe('the token Access adds', () => {
	test('a good one says who it is, and the keys are asked for once', async () => {
		const { access, asked } = checker()
		expect(await access.email(await sign(good))).toBe('me@example.com')
		expect(await access.email(await sign({ ...good, aud: AUD }))).toBe('me@example.com')
		expect(asked).toEqual([`${TEAM}/cdn-cgi/access/certs`])
	})

	test('any other is turned away', async () => {
		const { access } = checker()
		const bad: Record<string, string | null> = {
			none: null,
			nonsense: 'a.b.c',
			'another team': await sign({ ...good, iss: 'https://other.cloudflareaccess.com' }),
			'another app': await sign({ ...good, aud: ['b'.repeat(64)] }),
			'no app': await sign({ ...good, aud: undefined }),
			'run out': await sign({ ...good, exp: NOW / 1000 - 61 }),
			'never runs out': await sign({ ...good, exp: undefined }),
			'not yet': await sign({ ...good, nbf: NOW / 1000 + 61 }),
			'nobody': await sign({ ...good, email: undefined }),
			'signed by a stranger': await sign(good, undefined, stranger),
			'no signature': `${part({ alg: 'none', kid: 'one' })}.${part(good)}.`,
			'another algorithm': await sign(good, { alg: 'HS256', kid: 'one' }),
		}
		for (const [why, token] of Object.entries(bad)) expect(await access.email(token), why).toBe(null)
		const [head, , signature] = (await sign(good)).split('.')
		expect(await access.email(`${head}.${part({ ...good, email: 'you@example.com' })}.${signature}`)).toBe(null)
	})

	test('a new key is picked up, without asking for every unknown one', async () => {
		let kid = 'one'
		const { access, asked, now } = checker(() => kid)
		expect(await access.email(await sign(good))).toBe('me@example.com')
		kid = 'two'
		const next = await sign(good, { alg: 'RS256', kid: 'two' })
		expect(await access.email(next)).toBe(null)
		now.at += 31_000
		expect(await access.email(next)).toBe('me@example.com')
		expect(asked).toHaveLength(2)
	})
})

describe('the private copy', () => {
	const ASSETS = { fetch: async () => new Response('the app') }
	test('answers nothing until it is set up, and nothing to a stranger, the app’s files too', async () => {
		for (const path of ['/', '/api/me', '/api/socket']) {
			expect((await worker.fetch(new Request(`https://notes.example.com${path}`), { ASSETS })).status).toBe(503)
			expect((await worker.fetch(new Request(`https://notes.example.com${path}`), { ASSETS, ACCESS_TEAM: 'team.cloudflareaccess.com', ACCESS_AUD: AUD })).status).toBe(403)
		}
	})
})
