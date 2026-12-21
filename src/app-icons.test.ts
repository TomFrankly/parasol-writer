import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import base from '@parasolui/ui/icons/base.json'
import more from './assets/more-icons.json'

/** Every source file under `dir` (tests aside). */
function sources(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
		const path = join(dir, e.name)
		if (e.isDirectory()) return sources(path)
		return /\.(ts|svelte)$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [path] : []
	})
}

describe('the app’s icons', () => {
	it('are all in the local set, so none is fetched from the network', () => {
		const have = new Set([...Object.keys(base), ...Object.keys(more)])
		const missing = new Map<string, string>()
		for (const file of sources(join(__dirname))) {
			for (const [, name] of readFileSync(file, 'utf8').matchAll(/['"`](lucide:[a-z0-9-]+)['"`]/g)) if (!have.has(name)) missing.set(name, file)
		}
		// A name missing here: copy its entry from @iconify-json/lucide's icons.json into assets/more-icons.json.
		expect([...missing.keys()].sort()).toEqual([])
	})
})
