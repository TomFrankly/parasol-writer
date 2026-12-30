// @vitest-environment node
/** Any page the editor can hold keeps its words when Notion's Markdown is written from it, and an edit is one change that Notion can place. */
import { expect, it } from 'vitest'
import { pageSchemaWith } from '../compat/schema'
import { docJSON, readDoc } from '../model/read'
import { randomPage, said, search, type Json, type Making } from '../testing/arbitrary'
import { keyOf, plainOf } from './blocks'
import { changeFor, readNotion, writeNotion, type NotionBlock } from './index'

const schema = pageSchemaWith({})
const saved = (d: unknown) => docJSON(readDoc(schema, d).doc) as NotionBlock
const texts = (pieces: { text: string }[]) => pieces.map((p) => p.text)
/** Every letter on the page: Notion drops the spaces a block ends with. */
const letters = (d: NotionBlock) => plainOf(d.content ?? []).replace(/[\s\u200b\ufeff\u2028\u00a0]+/g, '')
/** The blocks, without the empty lines: one at a box's start is how Notion writes a box with no title, so they come and go. A box's title loses the spaces it starts with. */
const filled = (nodes: NotionBlock[]): string[] => nodes.filter((n) => n.type !== 'paragraph' || letters(n) || n.attrs?.color).map((n) => (n.content && n.type !== 'table' ? `${keyOf({ ...n, content: [] })}[${n.content[0]?.type === 'text' ? keyOf({ ...n, attrs: {} }) : filled(n.content)}]` : keyOf(n))).map((k) => k.replace(/\s/g, ''))

// These are written as their name or address, which isn't text on the page.
const MAKING: Making = { without: ['mention', 'inline_image', 'footnote', 'footnote_ref', 'page', 'database', 'embed', 'video', 'image', 'directive', 'html_comment'] }
const nested = (nodes: NotionBlock[], inside = false): boolean => nodes.some((n) => (n.type === 'column_list' && inside) || nested(n.content ?? [], inside || n.type === 'column_list'))

const RUNS = 600

it('keeps every word, and reads the same blocks the second time', () => {
	const fails = (j: Json): string | null => {
		const page = saved(j)
		// Columns in columns come back as one block kept as Notion wrote it.
		if (nested(page.content!)) return null
		const text = texts(writeNotion(page)).join('\n\n')
		const back = readNotion(text).doc
		if (letters(back) !== letters(page)) return `${letters(page)} came back as ${letters(back)}`
		const again = texts(writeNotion(saved(back))).join('\n\n')
		return String(filled(readNotion(again).doc.content!)) === String(filled(back.content!)) ? null : `${text}\n→\n${again}`
	}
	expect(said(search(RUNS, (rng) => randomPage(rng, MAKING), fails))).toBe('')
})

it('says what changed as one replacement of text that is there once', () => {
	const fails = (j: Json): string | null => {
		const { doc, pieces } = readNotion(texts(writeNotion(saved(j))).join('\n\n'))
		const before = texts(pieces).join('\n\n')
		if (texts(writeNotion(saved(doc), pieces)).join('\n\n') !== before) return 'changed with no edit'
		for (let i = 0; i < doc.content!.length; i++) {
			const edited = structuredClone(doc)
			edited.content!.splice(i, 1, { type: 'paragraph', content: [{ type: 'text', text: 'New' }] })
			const now = texts(writeNotion(saved(edited), pieces))
			const change = changeFor(texts(pieces), now)
			if (!change) continue
			if (change.type === 'replace_content') {
				if (change.replace_content.new_str !== now.join('\n\n')) return `block ${i}: the whole text isn’t the page`
				continue
			}
			const [{ old_str, new_str }] = change.update_content.content_updates
			if (before.split(old_str).length !== 2) return `block ${i}: the text to replace isn’t in one place`
			if (before.replace(old_str, () => new_str) !== now.join('\n\n')) return `block ${i}: the change doesn’t make the page`
		}
		return null
	}
	expect(said(search(RUNS / 4, (rng) => randomPage(rng, { ...MAKING, most: 6 }), fails))).toBe('')
})
