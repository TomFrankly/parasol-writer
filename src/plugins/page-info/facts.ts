/** What Page Info says about the open note or row besides its properties, for the side pane's tab and the phone's card. */
import type { DetailField } from '@parasolui/ui/desktop'
import { countWords, pageSchemaWith } from '@parasolui/editor'
import { readingText } from '@parasolui/ui/writing'
import { reading } from '../../lib/reading.svelte'
import { blockTree, rowOf } from '../../lib/blocks/block-tree.svelte'

const schema = pageSchemaWith({ footnotes: true })

function counts(row: { db: string; row: string }): { words: number; characters: number } {
	const db = blockTree.dbs.get(row.db)
	void db.source.cell(row.row, db.source.fields[0]?.id ?? '') // read again after an edit
	try {
		const doc = db.loaded ? db.source.body(row.row) : null
		const page = doc ? schema.nodeFromJSON(doc) : null
		return { words: page ? countWords(page) : 0, characters: page ? page.textBetween(0, page.content.size, '\n', ' ').length : 0 }
	} catch {
		return { words: 0, characters: 0 }
	}
}
export function factsOfRow(key: string | null): (DetailField & { value: string })[] {
	const row = rowOf(key)
	if (!row) return []
	const { words, characters } = counts(row)
	const n = (v: number) => v.toLocaleString('en-US')
	const where = blockTree.path(row.db).map((p) => p.title || 'Untitled').join(' › ')
	return [
		blockTree.isNote(key) ? { key: 'in', label: 'Folder', icon: 'lucide:folder', value: where } : { key: 'in', label: 'Database', icon: 'lucide:database', value: where },
		{ key: 'words', label: 'Words', icon: 'lucide:hash', value: n(words), copy: '' },
		{ key: 'characters', label: 'Characters', icon: 'lucide:type', value: n(characters), copy: '' },
		{ key: 'reading', label: 'Reading time', icon: 'lucide:book-open', value: readingText(words, reading.current), copy: '' },
	]
}
