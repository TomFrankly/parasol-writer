/**
 * Code files (the Code Files plugin): which files open as code, and reading and writing their text
 * so that saving changes only what was typed.
 *
 * - A file that isn't text (a null byte in its first 8 KB) or isn't valid UTF-8 doesn't open as code:
 *   it shows as any other file does, so a save can never write a changed copy of bytes it misread.
 * - A file over 1 MB opens read-only.
 * - Its line endings (Windows' CRLF or LF), a byte-order mark and whether it ends in a new line are
 *   kept: the editor works on LF text, and `encodeCode` puts back what the file had.
 */
import { extOf } from '../workspace/attachments.svelte'

/** Larger files open read-only. */
export const MAX_EDIT_BYTES = 1_000_000
/** How much of a file is looked at for a null byte. */
const SNIFF_BYTES = 8192

/** The extensions that open as code (lowercase, no dot), the language each loads in ./languages. */
export const CODE_EXTENSIONS = [
	'js', 'mjs', 'cjs', 'jsx', 'ts', 'mts', 'cts', 'tsx', 'json', 'jsonc', 'css', 'scss', 'less',
	'html', 'htm', 'svelte', 'vue', 'xml', 'py', 'rs', 'go', 'java', 'kt', 'c', 'h', 'cpp', 'cc', 'hpp',
	'cs', 'php', 'rb', 'swift', 'lua', 'sql', 'yaml', 'yml', 'toml', 'ini', 'sh', 'bash', 'zsh',
	'dockerfile', 'diff', 'patch', 'txt', 'log', 'csv', 'env',
] as const

/** A file's extension, or its name when it has none that counts (Dockerfile, .gitignore). */
function extFor(name: string): string {
	const lower = name.toLowerCase()
	if (lower === 'dockerfile' || lower.endsWith('.dockerfile')) return 'dockerfile'
	if (lower.startsWith('.') && !lower.slice(1).includes('.')) return lower.slice(1)
	return extOf(name)
}

/** Opens as code: its extension is one of ours or one the reader added (Settings › Plugins). */
export function isCodeFile(name: string, extra: readonly string[] = []): boolean {
	const ext = extFor(name)
	return !!ext && ((CODE_EXTENSIONS as readonly string[]).includes(ext) || extra.includes(ext))
}
export { extFor as codeExtOf }

/** The extensions a reader typed ("toml, .gql  astro") as a list: lowercase, no dots, no repeats. */
export function parseExtensions(typed: string): string[] {
	const out = typed
		.split(/[\s,;]+/)
		.map((e) => e.trim().replace(/^\*?\./, '').toLowerCase())
		.filter((e) => /^[a-z0-9][a-z0-9_+-]*$/.test(e))
	return [...new Set(out)]
}

export type CodeText = {
	/** The text with LF line endings, as the editor has it. */
	text: string
	/** The file's line ending, put back on save. */
	eol: '\n' | '\r\n'
	/** It starts with a UTF-8 byte-order mark, put back on save. */
	bom: boolean
	/** Too large to edit here. */
	readOnly: boolean
}
export type Refused = { refused: string }

/** A file's bytes as text to edit, or why they won't open as code. */
export function decodeCode(bytes: Uint8Array): CodeText | Refused {
	if (bytes.subarray(0, SNIFF_BYTES).includes(0)) return { refused: 'It isn’t a text file.' }
	let raw: string
	try {
		raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
	} catch {
		return { refused: 'It isn’t UTF-8 text.' }
	}
	const bom = raw.startsWith('﻿')
	if (bom) raw = raw.slice(1)
	const crlf = raw.match(/\r\n/g)?.length ?? 0
	const lf = (raw.match(/\n/g)?.length ?? 0) - crlf
	return { text: raw.replace(/\r\n/g, '\n'), eol: crlf > lf ? '\r\n' : '\n', bom, readOnly: bytes.length > MAX_EDIT_BYTES }
}

/** The editor's text as the file's text again: its line ending and byte-order mark put back. */
export function encodeCode(text: string, file: Pick<CodeText, 'eol' | 'bom'>): string {
	return (file.bom ? '﻿' : '') + (file.eol === '\n' ? text : text.replace(/\n/g, file.eol))
}
