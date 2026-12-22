/**
 * Who is asking, from the signed token Cloudflare Access adds to each request it lets through
 * (`Cf-Access-Jwt-Assertion`). Access already turns strangers away; this is the second lock, so a
 * mistake in the dashboard can't open the notes.
 */
export type AccessConfig = {
	/** The Zero Trust team: `name.cloudflareaccess.com`. */
	team: string
	/** The Access application's Audience (AUD) tag. */
	aud: string
}
type Key = JsonWebKey & { kid?: string }
type Claims = { iss?: string; aud?: string | string[]; exp?: number; nbf?: number; email?: string }

/** The team's address, and who its tokens say they are from. */
export const teamOrigin = (team: string) => new URL(team.includes('://') ? team : `https://${team}`).origin

const bytes = (part: string) => Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const json = (part: string) => JSON.parse(new TextDecoder().decode(bytes(part)))

/** Clocks may differ by this many seconds. */
const SKEW = 60
/** Access changes its keys every few weeks and keeps the old ones a week: an hour is safe to remember them. */
const KEEP = 60 * 60_000
/** A token with a key we don't know asks for the keys again, but not more often than this. */
const ASK_AGAIN = 30_000

export class AccessCheck {
	private keys = new Map<string, CryptoKey>()
	private asked = -Infinity
	private origin: string
	constructor(
		private config: AccessConfig,
		private get: (url: string) => Promise<Response> = (url) => fetch(url),
		private now: () => number = Date.now,
	) {
		this.origin = teamOrigin(config.team)
	}

	/** The address of the person signed in, or null when the token isn't one of ours. */
	async email(token: string | null): Promise<string | null> {
		if (!token) return null
		try {
			const [head, body, signature, extra] = token.split('.')
			if (!signature || extra !== undefined) return null
			const { alg, kid } = json(head) as { alg?: string; kid?: string }
			if (alg !== 'RS256' || !kid) return null
			const key = await this.key(kid)
			if (!key || !(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(signature), new TextEncoder().encode(`${head}.${body}`)))) return null
			const claims = json(body) as Claims
			const now = this.now() / 1000
			if (claims.iss !== this.origin) return null
			if (![claims.aud].flat().includes(this.config.aud)) return null
			if (typeof claims.exp !== 'number' || claims.exp <= now - SKEW) return null
			if (claims.nbf !== undefined && !(claims.nbf <= now + SKEW)) return null
			// A service token has no email: this copy is for people.
			return claims.email || null
		} catch {
			return null
		}
	}

	private async key(kid: string): Promise<CryptoKey | undefined> {
		const since = this.now() - this.asked
		if (since > KEEP || (!this.keys.has(kid) && since > ASK_AGAIN)) {
			this.asked = this.now()
			const answer = await this.get(`${this.origin}/cdn-cgi/access/certs`)
			if (answer.ok) {
				const { keys } = (await answer.json()) as { keys: Key[] }
				const read = await Promise.all(keys.filter((k) => k.kid).map(async (k) => [k.kid!, await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])] as const))
				this.keys = new Map(read)
			}
		}
		return this.keys.get(kid)
	}
}
