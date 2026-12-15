/**
 * Markup mode's Vite plugin. An app that puts `<MarkupMode />` on its page adds it next to the kit's:
 *
 *   import { parasol } from '@parasolui/ui/vite'
 *   import { markup } from '@parasolui/markup/vite'
 *   export default defineConfig({ plugins: [svelte(), tailwindcss(), parasol(), markup()] })
 *
 * On the dev server only (never in a build, never under Vitest):
 * - Source search: `/__markup/find?q=` answers with where some words live in the repo. `paths`
 *   limits it to those folders (from the repo's root).
 * - Source tags (./src-tags.mjs): every element a .svelte file writes carries
 *   `data-parasol-src="<file>:<line>"` (kit components at the line that used them), for the element
 *   picker and the browser's inspector. `srcTags: false` leaves them out.
 * - Where the app is: `__PARASOL_MARKUP_BASE__` (the app's folder from the repo's root) and
 *   `__PARASOL_MARKUP_REPO__` (the repo's folder on this machine), so a part's source is named the way
 *   the search names it. A build gets the base only.
 */
import { spawnSync } from 'node:child_process'
import { relative, resolve } from 'node:path'
import { srcTags } from './src-tags.mjs'

/** The git repo `dir` is in, or null outside one. */
function repoOf(dir) {
	const out = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', cwd: dir })
	return out.status === 0 ? out.stdout.trim() : null
}

/** Only the app's own page may ask: another site open in the browser can't read the repo. */
function fromOwnPage(req) {
	const site = req.headers['sec-fetch-site']
	if (site) return site === 'same-origin'
	const origin = req.headers.origin
	return !origin || new URL(origin).host === req.headers.host
}

/**
 * The source search alone, for a dev server: `/__markup/find?q=words` → up to six `file:line` hits
 * (from the repo's root) where the words appear in tracked files, tests left out. `markup()` adds it.
 */
export function markupFind({ paths = [], root } = {}) {
	return {
		name: 'parasol-markup-find',
		apply: 'serve',
		configureServer(server) {
			const repo = root ?? repoOf(server.config.root) ?? server.config.root
			server.middlewares.use('/__markup/find', (req, res) => {
				if (!fromOwnPage(req)) {
					res.statusCode = 403
					return res.end()
				}
				const q = new URL(req.url ?? '', 'http://x').searchParams.get('q')?.trim() ?? ''
				const grep = (s) => {
					if (s.length < 2) return []
					const args = ['grep', '-n', '-I', '-F', '-e', s, '--', ...(paths.length ? paths : ['.']), ':!*.test.ts', ':!*.spec.ts']
					const out = spawnSync('git', args, { encoding: 'utf8', cwd: repo })
					return out.stdout.split('\n').filter(Boolean).map((l) => l.split(':').slice(0, 2).join(':'))
				}
				// Long words can wrap across lines in a template, so a shorter start still finds them.
				let hits = grep(q)
				if (!hits.length && q.length > 28) hits = grep(q.slice(0, 28))
				res.setHeader('Content-Type', 'application/json')
				res.end(JSON.stringify(hits.slice(0, 6)))
			})
		},
	}
}

export function markup({ paths = [], srcTags: withTags = true } = {}) {
	const find = markupFind({ paths })
	/** The source tagger, made once the repo's folder is known (dev server only). */
	let tags
	return {
		name: 'parasol-markup',
		// vite-plugin-svelte reads this once the config is resolved: after `config` below has run.
		api: {
			get sveltePreprocess() {
				return tags
			},
		},
		config(config, { command }) {
			// Vitest serves too, but a test compiles the files as they are.
			const serving = command === 'serve' && !process.env.VITEST
			const root = resolve(config.root ?? process.cwd())
			const repo = repoOf(root)
			tags = serving && withTags ? srcTags({ repo: repo ?? root }) : undefined
			return {
				define: {
					__PARASOL_MARKUP_BASE__: JSON.stringify(repo ? relative(repo, root) : ''),
					// The repo's own folder on this machine, to name files outside the app (the kit's)
					// from the repo's root. Dev server only: a build never carries it.
					__PARASOL_MARKUP_REPO__: JSON.stringify(command === 'serve' && repo ? repo : ''),
				},
			}
		},
		configureServer(server) {
			find.configureServer(server)
		},
	}
}
