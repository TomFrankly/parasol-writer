/** The block's tests: Writer's page schema comes with the kit's Svelte parts, which Node can't load as they are. */
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { svelte } from '@sveltejs/vite-plugin-svelte'

export default defineConfig({
	root: fileURLToPath(new URL('.', import.meta.url)),
	plugins: [svelte({ configFile: false })],
	test: { name: 'notion', include: ['src/**/*.test.ts'], server: { deps: { inline: [/bits-ui/, /parasolui/, /svelte/, /runed/] } } },
})
