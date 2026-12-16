/**
 * The service worker, made at build time: a Vite plugin that writes `sw.js` with the list of every
 * file the build made (and every file in public/), so the app opens with no network once it has
 * been opened once. No library: the worker is the few lines below.
 *
 * - Install: caches every file under a name with the build's version (a hash of the file list).
 * - Fetch: same-site GETs come from that cache first; a page load gets the cached index.html, so
 *   the app opens offline. Anything else goes to the network.
 * - A new build: the new worker installs beside the old and waits. The page asks before it takes
 *   over ("A new version is ready" with Reload: src/lib/pwa.svelte.ts), then posts `skip-waiting`.
 * - Activate: caches from older builds are deleted.
 * - Spelling dictionaries (public/dictionaries, ~0.9 MB each) aren't cached on install: each is
 *   cached the first time it's used, in a cache of its own that outlives builds.
 * - Every file the build made is cached, the chunks loaded later with import() (Settings, the
 *   Teleprompter, Gallery and Table) included, so they open offline too. public/brand isn't (SKIP).
 *
 * Not in dev (`vite`): there's no service worker, so a code change shows at once.
 */
import { createHash } from 'node:crypto'
import { readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { Plugin } from 'vite'

/**
 * Files in public/ that aren't the app's to cache: large ones fetched when used (dictionaries) and
 * the share images and logos in brand/ (about 1.6 MB), which only link previews read, never the app.
 * And `_headers`, Cloudflare's settings, which it reads and never serves.
 */
const SKIP = [/^sounds\//, /^dictionaries\//, /^brand\//, /\.DS_Store$/, /^_headers$/]

function publicFiles(dir: string, root = dir): string[] {
	let out: string[] = []
	for (const name of readdirSync(dir)) {
		const path = join(dir, name)
		if (statSync(path).isDirectory()) out = out.concat(publicFiles(path, root))
		else out.push(relative(root, path).split('\\').join('/'))
	}
	return out
}

export function serviceWorker({ cacheName = 'parasol-writer', publicDir = 'public' } = {}): Plugin {
	return {
		name: 'parasol-writer:service-worker',
		apply: 'build',
		generateBundle(_options, bundle) {
			const built = Object.keys(bundle).filter((f) => !f.endsWith('.map'))
			let pub: string[] = []
			try {
				pub = publicFiles(publicDir).filter((f) => !SKIP.some((re) => re.test(f)))
			} catch {
				// No public folder.
			}
			const files = ['/', ...[...built, ...pub].sort().map((f) => `/${f}`)]
			const version = createHash('sha256').update(files.join('\n')).update(JSON.stringify(Object.values(bundle).map((b) => ('code' in b ? b.code.length : 0)))).digest('hex').slice(0, 12)
			this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker(cacheName, version, files) })
		},
	}
}

function worker(name: string, version: string, files: string[]) {
	return `// Parasol Writer's service worker, made by build/service-worker.ts. Version ${version}.
const CACHE = ${JSON.stringify(`${name}-${version}`)}
const FILES = ${JSON.stringify(files)}
const KEPT = ${JSON.stringify(`${name}-dictionaries`)}

self.addEventListener('install', (e) => {
	e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)))
})

self.addEventListener('activate', (e) => {
	e.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k.startsWith(${JSON.stringify(`${name}-`)}) && k !== CACHE && k !== KEPT).map((k) => caches.delete(k))))
			.then(() => self.clients.claim()),
	)
})

self.addEventListener('message', (e) => {
	if (e.data === 'skip-waiting') self.skipWaiting()
})

self.addEventListener('fetch', (e) => {
	const req = e.request
	if (req.method !== 'GET') return
	const url = new URL(req.url)
	if (url.origin !== self.location.origin) return
	const key = req.mode === 'navigate' ? '/' : url.pathname
	if (key.startsWith('/dictionaries/')) {
		e.respondWith(
			caches.open(KEPT).then((c) => c.match(key).then((hit) => hit || fetch(req).then((res) => (res.ok && c.put(key, res.clone()), res)))),
		)
		return
	}
	e.respondWith(
		caches.open(CACHE).then((c) => c.match(key).then((hit) => hit || fetch(req))),
	)
})
`
}
