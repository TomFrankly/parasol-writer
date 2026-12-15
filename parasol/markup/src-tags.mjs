/**
 * Source tags for the dev server: every element a .svelte file writes gets
 * `data-parasol-src="<file>:<line>"`, the file named from the repo's root (`apps/catalog/src/…svelte:88`,
 * `packages/ui/src/…/button.svelte:31`). Markup mode's element picker reads them to say which file and
 * line drew what's under the pointer, and they show in the browser's own element inspector.
 *
 * A kit component used in a file (`<Button>`, `<Dialog.Content>`: imported from `@parasolui/…`, or from a
 * file under `packages/`) is tagged at its call site too. The component passes the attribute on to
 * the element it draws, after that element's own tag, so a kit part names the line that used it.
 *
 * `markup()` (./vite.mjs) adds this as a Svelte preprocessor on the dev server only (never in a build, never under
 * Vitest), so a production bundle carries none of it.
 */
import { createRequire } from 'node:module'
import { dirname, relative, resolve, sep } from 'node:path'
import { parse } from 'svelte/compiler'

// svelte's own dependency, so the kit takes on none of its own.
const MagicString = createRequire(createRequire(import.meta.url).resolve('svelte/package.json'))('magic-string').default

export const ATTR = 'data-parasol-src'

/** Elements that get no tag (nothing drawn, or the attribute would change what they do). */
const SKIP = new Set(['title', 'meta', 'link', 'script', 'style', 'template', 'slot', 'base'])

/** Children of a node in Svelte's modern AST, block by block. */
const KIDS = ['fragment', 'nodes', 'body', 'consequent', 'alternate', 'pending', 'then', 'catch', 'fallback']

/** Line starts of `text`, for a binary search from an offset to its 1-based line. */
export function lineIndex(text) {
	const starts = [0]
	for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1)
	return (pos) => {
		let lo = 0
		let hi = starts.length - 1
		while (lo < hi) {
			const mid = (lo + hi + 1) >> 1
			if (starts[mid] <= pos) lo = mid
			else hi = mid - 1
		}
		return lo + 1
	}
}

/**
 * The names a component's instance script imports from the kit: `{ Button }` and default imports
 * in `names`, `* as Dialog` in `namespaces` (used as `<Dialog.Content>`). `isKit(specifier)` says
 * which imports are the kit's.
 */
export function kitNames(ast, isKit) {
	const names = new Set()
	const namespaces = []
	for (const node of ast.instance?.content?.body ?? []) {
		if (node.type !== 'ImportDeclaration' || !isKit(node.source.value)) continue
		for (const spec of node.specifiers) {
			if (spec.type === 'ImportNamespaceSpecifier') namespaces.push(spec.local.name)
			else names.add(spec.local.name)
		}
	}
	return { names, namespaces }
}

/**
 * Tags one file's elements. `file` is its absolute path, `repo` the folder its tag names it from.
 * Returns null when there's nothing to change (or the parser refuses it: the compiler reports that).
 */
export function tagSource(content, file, repo) {
	let ast
	try {
		ast = parse(content, { modern: true, filename: file })
	} catch {
		return null
	}
	const name = relative(repo, file).split(sep).join('/')
	const packages = resolve(repo, 'packages') + sep
	const isKit = (spec) => spec.startsWith('@parasolui/') || (spec.startsWith('.') && resolve(dirname(file), spec).startsWith(packages))
	const kit = kitNames(ast, isKit)
	const kitComponent = (n) => kit.names.has(n) || kit.namespaces.some((ns) => n.startsWith(`${ns}.`))
	const lineOf = lineIndex(content)
	const s = new MagicString(content)
	let touched = false
	const walk = (node) => {
		if (!node || typeof node !== 'object') return
		if (Array.isArray(node)) return node.forEach(walk)
		const element = node.type === 'RegularElement' && !SKIP.has(node.name)
		if (element || (node.type === 'Component' && kitComponent(node.name))) {
			const has = node.attributes?.some((a) => a.type === 'Attribute' && a.name === ATTR)
			const at = node.start + 1 + node.name.length
			if (!has && content.slice(node.start, at) === `<${node.name}`) {
				s.appendLeft(at, ` ${ATTR}="${name}:${lineOf(node.start)}"`)
				touched = true
			}
		}
		for (const key of KIDS) if (node[key]) walk(node[key])
	}
	walk(ast.fragment)
	if (!touched) return null
	return { code: s.toString(), map: s.generateMap({ hires: true, source: file }) }
}

/** The preprocessor (`markup` only). Files in node_modules are left alone. */
export function srcTags({ repo }) {
	return {
		name: 'parasol-src-tags',
		markup({ content, filename }) {
			if (!filename || !filename.endsWith('.svelte') || filename.includes(`${sep}node_modules${sep}`)) return
			return tagSource(content, filename, repo) ?? undefined
		},
	}
}
