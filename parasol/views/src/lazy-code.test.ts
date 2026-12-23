// What `import … from '@parasolui/views'` loads before anything is drawn: not the layouts, ProseMirror
// (the page's editor, the rich text field), the date panel or chrono-node. Those load on first use
// (layouts.ts, page/page-editor.ts, parts/CellEditor.svelte, the kit's dates.ts). This follows the
// static imports from the barrel, as a bundler would, and fails when one of them comes back. The
// same goes for the kit's ThemeMenu, whose picker loads when its button is pointed at or opened.
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const packages = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const exportsOf = new Map<string, Record<string, string>>()

/** A `@parasolui/<pkg>/<sub>` specifier as a file, through the package's exports (exact keys, then `./*` patterns). */
function parasolFile(spec: string): string | null {
	const [, pkg, sub = ''] = /^@parasolui\/([^/]+)(?:\/(.+))?$/.exec(spec) ?? []
	if (!pkg) return null
	if (!exportsOf.has(pkg)) exportsOf.set(pkg, JSON.parse(readFileSync(join(packages, pkg, 'package.json'), 'utf8')).exports ?? {})
	const map = exportsOf.get(pkg)!
	const key = sub ? `./${sub}` : '.'
	if (map[key]) return join(packages, pkg, map[key])
	for (const [pattern, target] of Object.entries(map)) {
		if (!pattern.includes('*')) continue
		const [pre, post] = pattern.split('*')
		if (key.startsWith(pre) && key.endsWith(post) && key.length >= pre.length + post.length) {
			const file = join(packages, pkg, target.replace('*', key.slice(pre.length, key.length - post.length)))
			if (existsSync(file)) return file
		}
	}
	return null
}

function relFile(from: string, spec: string): string | null {
	const base = resolve(dirname(from), spec.replace(/\.js$/, ''))
	for (const f of [base, `${base}.ts`, `${base}.svelte.ts`, join(base, 'index.ts')]) if (existsSync(f) && !f.endsWith('/') && /\.(ts|svelte|js|mjs|json)$/.test(f)) return f
	return null
}

// Static imports and re-exports, leaving out `import type` / `export type` and `import()`.
const STATIC = /^\s*(import|export)\s+(?!type\b)(?:([^'";]*?)\s+from\s+)?['"]([^'"]+)['"]/gm

/** A `{ a, b as c }` clause as [taken, given] name pairs; null for any other clause (default, namespace, `*`). */
function pairsOf(clause: string | undefined): [string, string][] | null {
	const list = /^\{([^}]*)\}$/.exec(clause?.trim() ?? '')?.[1]
	if (list === undefined) return null
	const names = list.split(',').map((n) => n.trim().replace(/^type\s+/, '').split(/\s+as\s+/))
	return names.filter((n) => n[0]).map((n) => [n[0], n[1] ?? n[0]])
}

/**
 * Every file and outside package the barrel reaches through static imports. A file reached only
 * for some of its names (`import { a } from`) is followed into the re-exports (`export { a } from`)
 * that give one of them, as a bundler drops the others.
 */
function reach(entry: string) {
	const files = new Set<string>()
	const outside = new Set<string>()
	/** The names each file was reached for so far; null, all of them. */
	const wanted = new Map<string, Set<string> | null>()
	const walk = (file: string, names: Set<string> | null) => {
		const had = wanted.get(file)
		if (wanted.has(file) && (had === null || (names && [...names].every((n) => had!.has(n))))) return
		wanted.set(file, had === undefined || names === null || had === null ? names : new Set([...had, ...names]))
		files.add(file)
		if (!/\.(ts|svelte)$/.test(file)) return
		const want = wanted.get(file)!
		for (const [, kind, clause, spec] of readFileSync(file, 'utf8').matchAll(STATIC)) {
			const pairs = pairsOf(clause)
			// A re-export passes on only the names this file was reached for.
			const used = pairs && kind === 'export' && want ? pairs.filter(([, given]) => want.has(given)) : pairs
			if (used && !used.length) continue
			const takes = used ? new Set(used.map(([taken]) => taken)) : kind === 'export' && clause?.trim() === '*' ? want : null
			if (spec.startsWith('.')) {
				const f = relFile(file, spec)
				if (f) walk(f, takes)
			} else if (spec.startsWith('@parasolui/')) {
				const f = parasolFile(spec)
				if (f) walk(f, takes)
			} else outside.add(spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0])
		}
	}
	walk(entry, null)
	return { files: [...files].map((f) => relative(packages, f)), outside: [...outside] }
}

describe('ThemeMenu draws its button without the theme picker', () => {
	const { files } = reach(join(packages, 'ui/src/components/theme-picker/theme-menu.svelte'))

	it('follows the menu into its popover and the picker’s loader (the check itself works)', () => {
		expect(files).toContain('ui/src/components/popover/index.ts')
		expect(files).toContain('ui/src/components/theme-picker/picker-code.svelte.ts')
	})

	it('leaves out the picker, its gallery, swatches and Look settings', () => {
		const picker = /^ui\/src\/components\/(theme-picker\/theme-(picker|swatch)|gallery-picker\/|tile-picker\/|look-tile\/|appearance-settings\/|select\/)/
		expect(files.filter((f) => picker.test(f))).toEqual([])
	})
})

describe('a page’s cover draws without its picker', () => {
	const { files } = reach(join(packages, 'ui/src/components/cover/cover.svelte'))

	it('follows the cover into its picture and the picker’s loader (the check itself works)', () => {
		expect(files).toContain('ui/src/picture/picture.ts')
		expect(files).toContain('ui/src/components/picture-picker/picker-code.svelte.ts')
	})

	it('leaves out the picker and the picture sources it searches', () => {
		expect(files.filter((f) => /^(sources\/|ui\/src\/(picture\/(sources|gradients)|paint\/gradient)\.ts|ui\/src\/components\/picture-picker\/picture-picker)/.test(f))).toEqual([])
	})
})

describe('@parasolui/views loads its heavy parts on first use', () => {
	const { files, outside } = reach(join(packages, 'views/src/index.ts'))

	it('follows the barrel into the views (the check itself works)', () => {
		expect(files).toContain('views/src/ViewHost.svelte')
		expect(files).toContain('views/src/parts/LazyLayout.svelte')
		expect(outside).toContain('svelte')
	})

	it('leaves the layouts out', () => {
		for (const l of ['table/Table.svelte', 'list/List.svelte', 'gallery/Gallery.svelte', 'board/Board.svelte', 'calendar/Calendar.svelte']) expect(files).not.toContain(`views/src/${l}`)
	})

	it('leaves out ProseMirror, the page editor, the date panel, chrono-node and code highlighting', () => {
		expect(outside.filter((p) => /^(prosemirror-|chrono-node$|highlight\.js$|lowlight$)/.test(p))).toEqual([])
		expect(files.filter((f) => f.startsWith('editor/src/') && !/^editor\/src\/ui\/(title-flow|textarea-caret)\.ts$/.test(f))).toEqual([])
		expect(files).not.toContain('views/src/parts/RichField.svelte')
		expect(files).not.toContain('ui/src/components/date-picker/date-panel.svelte')
	})
})

describe('an app that copied the starter draws its first screen without Settings and the command palette', () => {
	const { files } = reach(resolve(packages, '../apps/starter/src/App.svelte'))

	it('follows the app into the shell (the check itself works)', () => {
		expect(files).toContain('ui/src/desktop/Sidebar.svelte')
	})

	it('leaves out the Settings dialog and the palette', () => {
		expect(files.filter((f) => /(^|\/)(Settings|SettingsDialog|CommandPalette)\.svelte$/.test(f))).toEqual([])
	})
})

describe('a layout draws its rows without the page editor', () => {
	// A layout's code comes before the view's first rows; a card's page preview (the page schema,
	// ProseMirror) loads apart from it (gallery/page-preview.ts), only when a card shows page content.
	for (const l of ['table/Table.svelte', 'list/List.svelte', 'gallery/Gallery.svelte', 'board/Board.svelte', 'calendar/Calendar.svelte', 'graph/Graph.svelte']) {
		it(`leaves ProseMirror and the page schema out of ${l}`, () => {
			const { files, outside } = reach(join(packages, 'views/src', l))
			expect(files).toContain(`views/src/${l}`)
			expect(outside.filter((p) => p.startsWith('prosemirror-'))).toEqual([])
			expect(files.filter((f) => /^editor\/src\/(presets\/|model\/|core\/(schema|extension)\.ts$|ui\/(preview\.ts|PagePreview\.svelte)$)/.test(f))).toEqual([])
		})
	}
})
