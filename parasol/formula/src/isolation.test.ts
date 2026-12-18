import { describe, expect, it } from 'vitest'

/**
 * The formula folder is a module other apps copy as is, so nothing in it reaches into the app.
 * Packages are fine; so is `editor/host.ts`, the one seam for the host's UI pieces.
 */
const SOURCES = import.meta.glob<string>(['./**/*.ts', './**/*.svelte'], { query: '?raw', import: 'default', eager: true })
const SEAM = './editor/host.ts'

/** Joins a relative import onto the importing file's folder; null when it climbs out of this folder. */
function within(from: string, spec: string): string | null {
	const parts = from.split('/').slice(0, -1)
	for (const part of spec.split('/')) {
		if (part === '..') {
			parts.pop()
			if (parts.length === 0) return null
		} else if (part !== '.') parts.push(part)
	}
	return parts.join('/')
}

describe('formula module', () => {
	it('finds its own files', () => {
		expect(Object.keys(SOURCES).length).toBeGreaterThan(40)
	})

	it('imports nothing from outside its folder but through the host seam', () => {
		const leaks: string[] = []
		for (const [path, text] of Object.entries(SOURCES)) {
			if (path === SEAM) continue
			for (const [, spec] of text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
				const local = spec.startsWith('.')
				if (local ? within(path, spec) === null : spec.startsWith('$') || spec.startsWith('@/') || spec.startsWith('src/')) leaks.push(`${path}: ${spec}`)
			}
		}
		expect(leaks).toEqual([])
	})

	it('keeps the language free of Svelte, the DOM, the other kit packages and eval; only re2.ts loads re2js', () => {
		const found: string[] = []
		for (const [path, text] of Object.entries(SOURCES)) {
			if (path.startsWith('./editor/') || path.startsWith('./views/') || path.endsWith('.test.ts')) continue
			for (const [, spec] of text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
				if (spec.startsWith('.')) {
					if (/\/(editor|views)\//.test(`/${within(path, spec)}/`)) found.push(`${path}: ${spec}`)
				} else if (spec !== 're2js' || path !== './re2.ts') found.push(`${path}: ${spec}`)
			}
			const code = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
			if (/\b(document|window|HTMLElement|new Function|eval)\s*[.(]/.test(code)) found.push(`${path}: DOM or eval`)
		}
		expect(found).toEqual([])
	})
})
