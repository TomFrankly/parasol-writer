/**
 * How a note's single line breaks read: as Obsidian shows them when the note is in an Obsidian vault.
 *
 * Obsidian's Strict line breaks setting is off unless someone turns it on. Off, each line break shows
 * as a new line, so a note written there has one line break between paragraphs and no blank line,
 * and Markdown's own reading (the lines joined into one paragraph) shows it as one wall of text.
 * Writer reads the vault's setting from `.obsidian/app.json`, in the nearest folder above the note
 * that has an `.obsidian` folder: off (or not set), each line is a paragraph of its own
 * (`'paragraph'`), and paragraphs added in Writer are written with one line break between them.
 * Anywhere else, Markdown's reading (`'space'`).
 */
import type { LineBreaks } from '@parasolui/editor/markdown'
import { join, parentOf, type RootFS } from '../fs/types'

/** Per root, per folder: its vault's reading, looked up once (a change to the setting shows on the next launch). */
const known = new WeakMap<RootFS, Map<string, Promise<LineBreaks>>>()

/** The reading for a vault folder's `.obsidian/app.json`, or null when the folder has no `.obsidian`. */
async function vaultAt(fs: RootFS, dir: string): Promise<LineBreaks | null> {
	const info = await fs.stat(join(dir, '.obsidian')).catch((): null => null)
	if (info?.kind !== 'directory') return null
	try {
		const app = JSON.parse((await fs.read(join(dir, '.obsidian', 'app.json'))).text) as { strictLineBreaks?: unknown }
		return app.strictLineBreaks === true ? 'space' : 'paragraph'
	} catch {
		// No app.json (or one that doesn't read): Obsidian's defaults, which leave Strict line breaks off.
		return 'paragraph'
	}
}

/** How the note at `path` (in `fs`) reads its single line breaks. */
export function lineBreaksFor(fs: RootFS, path: string): Promise<LineBreaks> {
	let byDir = known.get(fs)
	if (!byDir) known.set(fs, (byDir = new Map()))
	const look = (dir: string): Promise<LineBreaks> => {
		let found = byDir.get(dir)
		if (!found) {
			found = vaultAt(fs, dir).then((got) => got ?? (dir ? look(parentOf(dir)) : 'space'))
			byDir.set(dir, found)
		}
		return found
	}
	return look(parentOf(path))
}
