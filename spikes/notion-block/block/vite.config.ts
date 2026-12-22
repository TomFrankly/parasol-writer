/**
 * The block's build: Writer's own app (src/main.ts), with the modules a Notion block can't use, or
 * has its own of, swapped as they're imported. Nothing in Writer is changed, so a newer Writer comes
 * in by merging its branch.
 *
 * Notion's sandbox allows no inline scripts, so the kit's theme boot script and offline worker are
 * left out (`theme` and `offline` aren't set), and every path is relative.
 */
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import tailwindcss from '@tailwindcss/vite'
import { parasol } from '@parasolui/ui/vite'
import { hoverMedia } from '../../../build/hover-media'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const writer = (path: string) => here(`../../../${path}`)

/** Writer's module, and what is used in its place. */
const SWAPS: Record<string, string> = {
	'src/lib/fs/sqlite-vault.ts': 'vault.ts',
	'src/settings-pages.ts': 'settings-pages.ts',
	'src/plugins/index.ts': 'plugins.ts',
	'src/panes/WorkspaceSwitcher.svelte': 'WorkspaceMenu.svelte',
	'src/lib/export/export.ts': 'export.ts',
	'src/lib/installed-app.ts': 'installed-app.ts',
	'src/lib/install-hint.ts': 'install-hint.ts',
	'src/lib/backup/backups.svelte.ts': 'backups.ts',
	'src/lib/spelling/speller.svelte.ts': 'speller.ts',
	'src/lib/spelling/spell-extension.ts': 'spell-extension.ts',
	'parasol/ui/src/offline.svelte.ts': 'offline.ts',
}
/** Swapped only where App.svelte asks for it. */
const IN_APP: Record<string, string> = { 'parasol/ui/src/actions.ts': 'actions.ts' }

function swaps(): Plugin {
	const table = (from: Record<string, string>) =>
		new Map(
			Object.entries(from).map(([was, now]) => {
				if (!existsSync(writer(was))) throw new Error(`Writer has no ${was} any more: see what took its place, and swap that`)
				return [writer(was), here(`src/swaps/${now}`)]
			}),
		)
	const [all, app] = [table(SWAPS), table(IN_APP)]
	return {
		name: 'writer-in-notion',
		enforce: 'pre',
		async resolveId(source, importer, options) {
			// (The dev server asks for a module's own address in index.html's name.)
			if (!importer || importer.endsWith('/index.html') || importer.includes('/src/swaps/')) return null
			const got = await this.resolve(source, importer, { ...options, skipSelf: true })
			const id = got?.id.split('?')[0]
			if (!id) return null
			// Its styles are in the block's own stylesheet already (app.css).
			if (id === writer('src/app.css') && importer.split('?')[0] === writer('src/main.ts')) return '\0no-styles'
			return all.get(id) ?? (importer.split('?')[0] === writer('src/App.svelte') ? app.get(id) : undefined) ?? null
		},
		load: (id) => (id === '\0no-styles' ? '' : undefined),
		transform(code, id) {
			if (id.split('?')[0] !== writer('src/plugins/timer/timer.ts')) return
			const at = "sounds: { start: '/sounds/"
			if (!code.includes(at)) throw new Error('Writer’s timer names its sounds another way now: see swaps/sounds.ts')
			return `import { player } from ${JSON.stringify(here('src/swaps/sounds.ts'))}\n${code.replace(at, `player: player, ${at}`)}`
		},
	}
}

/**
 * Has the page fetch the app's files from the start, side by side with Notion's answers: Writer's code
 * runs only once the settings are there, and would only be asked for then.
 */
function early(): Plugin {
	const first = ['src/main.ts', 'src/lib/fs/sqlite-vault.ts', 'src/lib/blocks/block-tree.svelte.ts'].map(writer).concat(here('src/sdk.ts'), here('src/swaps/vault.ts'))
	return {
		name: 'writer-early',
		apply: 'build',
		transformIndexHtml: {
			order: 'post',
			handler(_html, { bundle }) {
				const files = new Set<string>()
				const add = (file: string) => {
					const chunk = bundle?.[file]
					if (files.has(file) || chunk?.type !== 'chunk') return
					files.add(file)
					chunk.imports.forEach(add)
				}
				for (const chunk of Object.values(bundle ?? {})) if (chunk.type === 'chunk' && chunk.moduleIds.some((id) => first.includes(id))) add(chunk.fileName)
				return [...files].map((file) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `./${file}` }, injectTo: 'head' }))
			},
		},
	}
}

export default defineConfig({
	root: here('.'),
	base: './',
	publicDir: false,
	plugins: [swaps(), svelte(), tailwindcss(), parasol({ icons: writer('src/app-icons.ts') }), early()],
	css: { postcss: { plugins: [hoverMedia()] } },
	optimizeDeps: { entries: ['index.html'] },
	server: { port: 5425, strictPort: true, fs: { allow: [writer('')] } },
	build: { target: 'esnext', modulePreload: { polyfill: false }, outDir: here('./dist'), emptyOutDir: true },
	worker: { format: 'es' },
})
