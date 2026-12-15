import { defineConfig } from 'vitest/config'

// Only the app's own tests: the kit's in parasol/ run in the kit's repo.
export default defineConfig({ test: { include: ['src/**/*.test.ts'] } })
