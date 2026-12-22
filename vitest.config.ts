import { defineConfig } from 'vitest/config'
import { svelte } from '@sveltejs/vite-plugin-svelte'

// Only the app's own tests: the kit's in parasol/ run in the kit's repo. The Svelte plugin compiles
// the stores' runes (.svelte.ts).
// The Notion version's tests are a project of their own (notion/): they run with these, so a change here
// that it doesn't know about shows up at once.
export default defineConfig({ test: { projects: [{ plugins: [svelte()], test: { name: 'writer', include: ['src/**/*.test.ts', 'server/**/*.test.ts'] } }, './notion/block/vitest.config.ts'] } })
