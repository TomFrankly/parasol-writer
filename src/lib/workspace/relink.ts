/**
 * Links that follow a note, a file or a folder when it's renamed or moved, as Obsidian updates them:
 * `[[Note]]`, `[[Note#Heading|Name]]`, `![[picture.png]]` and Markdown links (`[x](Folder/Note.md)`,
 * `![](attachments/a%20b.png)`) in every note that pointed at what moved, and the relative links of a
 * note that moved itself. A link is changed only when it pointed at a file before and wouldn't find
 * that file after: everything else in the note stays as written, broken links and code included.
 */
import { pickFile, resolvePath } from '../editor/find-file'

const NOTE = /\.(md|markdown)$/i
const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')
const baseOf = (p: string) => p.slice(p.lastIndexOf('/') + 1)

/** The new path of a path, when `from` (a file or a folder) moved to `to`. */
export function mover(from: string, to: string): (path: string) => string {
	return (p) => (p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p)
}

/** Where the text has code (fenced blocks, inline code): links there are left alone. */
function codeRanges(text: string): [number, number][] {
	const out: [number, number][] = []
	const fence = /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[^\n]*$|(?![\s\S]))/gm
	for (const m of text.matchAll(fence)) out.push([m.index, m.index + m[0].length])
	const inline = /(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g
	for (const m of text.matchAll(inline)) if (!out.some(([a, b]) => m.index >= a && m.index < b)) out.push([m.index, m.index + m[0].length])
	return out
}

/** A link's file in `files`, read from the note at `notePath`: a wiki target finds a note without `.md` too. */
function wikiFile(target: string, files: readonly string[], notePath: string): string | null {
	return pickFile(target, files, notePath) ?? (NOTE.test(target) ? null : pickFile(`${target}.md`, files, notePath))
}

/** The target a wiki link to `path` is written with from the note at `notePath`, in the style of `was`. */
function wikiTarget(was: string, path: string, files: readonly string[], notePath: string): string {
	const keepExt = NOTE.test(was) || !NOTE.test(path)
	const shown = (p: string) => (keepExt ? p : p.replace(NOTE, ''))
	if (!was.includes('/')) {
		const name = shown(baseOf(path))
		if (wikiFile(name, files, notePath) === path) return name
	}
	return shown(path)
}

/** A Markdown link's file (a path from the note's folder, else from the top), or null. */
function hrefFile(href: string, files: ReadonlySet<string>, notePath: string): { path: string; top: boolean } | null {
	let rel: string
	try {
		rel = decodeURI(href)
	} catch {
		rel = href
	}
	const near = resolvePath(dirOf(notePath), rel)
	if (files.has(near)) return { path: near, top: false }
	const top = resolvePath('', rel)
	if (files.has(top)) return { path: top, top: true }
	return null
}

/** `to` as a path from the folder `dir`. */
function relative(dir: string, to: string): string {
	const a = dir ? dir.split('/') : []
	const b = to.split('/')
	let n = 0
	while (n < a.length && n < b.length - 1 && a[n] === b[n]) n++
	return [...a.slice(n).map(() => '..'), ...b.slice(n)].join('/')
}

const WIKI = /(!?)\[\[([^[\]|#^\n]+)([#^][^[\]|\n]*)?(\|[^[\]\n]*)?\]\]/g
// `[text](href "title")`, `[text](<href with spaces>)`, and the same with `!` for a picture.
const LINK = /(!?\[(?:[^[\]\n]|\[[^[\]\n]*\])*\]\()(<[^<>\n]+>|[^\s()<>]+)((?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\))/g

/**
 * The note's text with its links following what moved, or null when none had to change.
 * `oldPath` and `newPath` are the note's own path before and after; `before` is every file's path
 * before the move (hidden folders left out) and `moved` gives each one's path after.
 */
export function relinked(text: string, oldPath: string, newPath: string, before: readonly string[], moved: (path: string) => string): string | null {
	if (!text.includes('[[') && !text.includes('](')) return null
	const after = before.map(moved)
	const beforeSet = new Set(before)
	const afterSet = new Set(after)
	const code = codeRanges(text)
	const inCode = (i: number) => code.some(([a, b]) => i >= a && i < b)
	let changed = false

	let out = text.replace(WIKI, (all, bang: string, target: string, sub: string | undefined, alias: string | undefined, at: number) => {
		if (inCode(at)) return all
		const t = target.trim()
		const was = wikiFile(t, before, oldPath)
		if (!was) return all
		const now = moved(was)
		if (wikiFile(t, after, newPath) === now) return all
		changed = true
		return `${bang}[[${wikiTarget(t, now, after, newPath)}${sub ?? ''}${alias ?? ''}]]`
	})

	out = out.replace(LINK, (all, head: string, raw: string, tail: string, at: number) => {
		if (inCode(at)) return all
		const angled = raw.startsWith('<')
		const bare = angled ? raw.slice(1, -1) : raw
		if (/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(bare)) return all
		const cut = bare.search(/[?#]/)
		const href = cut < 0 ? bare : bare.slice(0, cut)
		const rest = cut < 0 ? '' : bare.slice(cut)
		if (!href) return all
		const was = hrefFile(href, beforeSet, oldPath)
		if (!was) return all
		const now = moved(was.path)
		if (hrefFile(href, afterSet, newPath)?.path === now) return all
		changed = true
		const path = was.top ? now : relative(dirOf(newPath), now)
		const written = angled ? `<${path}${rest}>` : `${href.includes('%') || /\s/.test(path) ? encodeURI(path) : path}${rest}`
		return `${head}${written}${tail}`
	})

	return changed ? out : null
}

/** Whether a file is a note whose links are followed. */
export const isNoteFile = (path: string) => NOTE.test(path)
