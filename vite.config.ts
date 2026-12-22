/**
 * The starter: the smallest app on Parasol UI. Copy this folder into a new repo, with the kit's packages
 * in parasol/, to start an app (docs/start/quick-start.md).
 *
 *   npm run dev     → http://localhost:5410   (in the kit's repo: npm run dev -w starter)
 *   npm run build   → dist/
 */
import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import tailwindcss from '@tailwindcss/vite'
import { parasol } from '@parasolui/ui/vite'
import { THEME } from './src/theme-options'
import { siteUrl } from './build/site-url'
import { markup } from '@parasolui/markup/vite'
import { hoverMedia } from './build/hover-media'

export default defineConfig({
	plugins: [
		svelte(),
		// Tailwind 4 builds the utility classes the app's and the kit's components use (app.css says where to look).
		tailwindcss(),
		parasol({
			// The app's icon module. The kit's ParasolIcon imports it as `#app-icons`, so the icons it
			// registers draw at once. Left out, every icon is fetched from the Iconify API as it's drawn.
			icons: 'src/app-icons.ts',
			// The same options App.svelte gives createTheme: the plugin adds a script to index.html's <head> that
			// puts the saved theme on the page before the first frame, so a reload doesn't flash the default theme.
			// `pageColors` also paints <html> in the saved theme's background there, before the stylesheet is in,
			// so the phone app (and a slow connection) never shows a white page under a dark theme.
			theme: { ...THEME, pageColors: true },
			// sw.js, which saves the build so the app opens with no network (App.svelte starts it). The share
			// images and logos in brand/ (1.6 MB) are only for link previews; a spelling dictionary (0.9 MB
			// each) is saved the first time it's used.
			offline: { skip: ['brand/**'], saveOnUse: ['dictionaries/**'] },
		}),
		// The site's address in index.html's share cards (build/site-url.ts; set SITE_URL to change it).
		siteUrl(),
		// Dev builds: Markup mode's source tags and search (the Dev menu). A build carries none of it.
		markup(),
	],
	// Hover styles only with a pointer that hovers: a touch screen leaves them behind (build/hover-media.ts).
	css: { postcss: { plugins: [hoverMedia()] } },
	// A fixed port, so the address doesn't change between runs. Give a new app a port of its own.
	server: { port: Number(process.env.PORT) || 5410, strictPort: true },
	build: { target: 'esnext', modulePreload: { polyfill: false } },
	// A database workspace's worker (src/lib/fs/sqlite-worker.ts) is a module, as SQLite's own loader is.
	worker: { format: 'es' },
	// sqlite-wasm finds its .wasm beside its own file, which Vite's pre-bundling would move.
	optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
})
