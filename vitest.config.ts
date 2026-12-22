import { defineConfig } from 'vitest/config'
import { svelte } from '@sveltejs/vite-plugin-svelte'

// Only the app's own tests: the kit's in parasol/ run in the kit's repo. The Svelte plugin compiles
// the stores' runes (.svelte.ts).
export default defineConfig({ plugins: [svelte()], test: { include: ['src/**/*.test.ts', 'server/**/*.test.ts'] } })
