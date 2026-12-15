/**
 * Dev builds only (`import.meta.env.DEV`): the Dev group in ⌘K and the sidebar's Dev menu.
 * - Markup Mode: the kit's markup tool over the running app (change words, try styles, pin notes).
 * - Insert Sample Blocks: one of each block the editor writes, at the caret (src/dev/samples.ts).
 */
import type { Action } from '@parasolui/ui/actions'
import type { PageEditorHandle } from '@parasolui/editor'
import { markup, setMarkup } from '@parasolui/markup'
import { readNote } from '../lib/markdown/note-file'
import { noteSchema } from '../lib/markdown/schema'
import { SAMPLE_BLOCKS } from './samples'

export const DEV = import.meta.env.DEV

/** Puts the sample blocks at the caret, as one undo step. */
export function insertSamples(editor: PageEditorHandle) {
	const doc = readNote(SAMPLE_BLOCKS, noteSchema).doc
	const { view } = editor
	view.dispatch(view.state.tr.replaceSelection(doc.slice(0, doc.content.size)).scrollIntoView())
	view.focus()
}

export function devActions(editor: () => PageEditorHandle | null): Action[] {
	if (!DEV) return []
	return [
		{
			id: 'dev.markup',
			label: 'Markup Mode',
			labelNow: () => (markup.on ? 'Turn Off Markup Mode' : 'Markup Mode'),
			group: 'Dev',
			icon: 'lucide:pen-tool',
			aliases: ['markup', 'inspect', 'annotate'],
			inFields: true,
			run: () => setMarkup(!markup.on),
		},
		{
			id: 'dev.samples',
			label: 'Insert Sample Blocks',
			group: 'Dev',
			icon: 'lucide:blocks',
			aliases: ['sample content', 'test blocks'],
			enabled: () => !!editor(),
			run: () => {
				const e = editor()
				if (e) insertSamples(e)
			},
		},
	]
}
