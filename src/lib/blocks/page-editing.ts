/**
 * What a Block Tree page's editor and a database row's page's editor (a Notes workspace's note)
 * share with a Markdown note's: spell check (the red underline and its right-click menu) and Add
 * to Dictionary on a selected word.
 */
import type { EditorMenuItem, Extension, PageEditorHandle } from '@parasolui/editor'
import { audioEmbeds, audioViews } from '../editor/audio-embeds.svelte'
import { speller } from '../spelling/speller.svelte'
import { blockTree } from './block-tree.svelte'
import { moreBlocks } from './more-blocks'
import { spelling } from '../spelling/spell-extension'

/** Right-click on one selected word: add it to your dictionary (spell check on, not added yet). */
export function textItems(text: string): EditorMenuItem[] {
	const word = text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
	if (!speller.on || !/^[\p{L}\p{N}][\p{L}\p{N}'’-]*$/u.test(word) || speller.custom.current.some((w) => w.toLowerCase() === word.toLowerCase())) return []
	return [{ id: 'add-to-dictionary', label: `Add “${word}” to Dictionary`, icon: 'lucide:book-plus', run: () => speller.add(word) }]
}

/** The editors of the pages that are open, by row key (a row's page) or page id: a command (Zoom Into Heading) reads the caret from the one in front, and "save now" asks each for typing still in its pause. */
export const rowEditors = new Map<string, PageEditorHandle>()

/** Audio in a page: the block, its player, and recording into the page; the file is kept in the workspace. */
export const pageAudio: Extension[] = [audioEmbeds, audioViews({ blob: (src) => blockTree.file(src), save: (file) => blockTree.saveFile(file) }), ...moreBlocks]
/** The same for a page as it was (its history): played, not recorded into. */
export const pageAudioShown: Extension[] = [audioEmbeds, audioViews({ blob: (src) => blockTree.file(src) }), ...moreBlocks]

/** One editor's spell check (each editor gets its own). */
export const spellCheck = (): Extension => spelling(speller)
