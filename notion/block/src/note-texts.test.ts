// Saves while the note is changing in Notion too: nothing typed there is lost, whatever order things happen in.
import { expect, it } from 'vitest'
import type { Cache } from './cache'
import { NoteTexts } from './note-texts'
import { ApiError, type Bodies } from './types'

const PAGE = '# Plan\n\nIn the middle\n\n<page url="https://notion.example/1">\nA subpage\n</page>'
type Doc = { type: string; content: { type: string; content?: unknown[] }[] }

function note(markdown = PAGE) {
	const page = { markdown, down: 0, sent: 0 }
	const body = () => ({ markdown: page.markdown, truncated: false, warnings: [] as string[] })
	const bodies = {
		read: async () => body(),
		change: async (_: string, change: Parameters<Bodies['change']>[1]) => {
			page.sent++
			let now = page.markdown
			if (change.type === 'replace_content') now = change.replace_content.new_str
			else for (const { old_str, new_str } of change.update_content.content_updates) {
				if (now.split(old_str).length !== 2) throw new ApiError('validation_error', 'old_str has to match one place')
				now = now.replace(old_str, () => new_str)
			}
			// Down from this request on, for as many as it says.
			if (page.down && page.down-- > 0) throw new Error('offline')
			page.markdown = now
			return body()
		},
	} as unknown as Bodies
	const said: string[] = []
	const texts = new NoteTexts(bodies, { keepText: () => {} } as unknown as Cache, () => {}, () => null, (m) => said.push(m))
	return { page, texts, said }
}
const titled = (doc: unknown, title: string): Doc => {
	const d = doc as Doc
	return { ...d, content: [{ ...d.content[0], content: [{ type: 'text', text: title }] }, ...d.content.slice(1)] }
}

it('keeps a block added in Notion when more saves were already waiting', async () => {
	const { page, texts } = note()
	const { doc, rev } = await texts.read('n')
	page.markdown += '\n\nTyped in Notion'
	await Promise.all(['A', 'AB', 'ABC'].map((title) => texts.save('n', titled(doc, title), rev)))
	expect(page.markdown).toBe(`${PAGE.replace('Plan', 'ABC')}\n\nTyped in Notion`)
})

it('keeps a block added in Notion when a save was refused and sending it again failed too', async () => {
	const { page, texts } = note()
	const { doc, rev } = await texts.read('n')
	page.markdown = `${PAGE.replace('Plan', 'Their plan')}\n\nTyped in Notion`
	page.down = 1
	await expect(texts.save('n', titled(doc, 'A'), rev)).rejects.toThrow('offline')
	await texts.save('n', titled(doc, 'AB'), rev)
	expect(page.markdown).toBe(`${PAGE.replace('Plan', 'AB')}\n\nTyped in Notion`)
})

it('keeps both when the same text changed there and another save was waiting', async () => {
	const { page, texts, said } = note()
	const { doc, rev } = await texts.read('n')
	page.markdown = `${PAGE.replace('Plan', 'Their plan')}\n\nTyped in Notion`
	await Promise.all(['A', 'AB'].map((title) => texts.save('n', titled(doc, title), rev)))
	expect(page.markdown).toBe(`${PAGE.replace('Plan', 'AB')}\n\nTyped in Notion`)
	expect(said[0]).toContain('changed in Notion in the same place')
})

const lines = (...words: string[]) => ({ type: 'doc', content: words.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) })

it('keeps what was added in Notion to a page that was empty here', async () => {
	const { page, texts } = note('')
	const { rev } = await texts.read('n')
	page.markdown = 'Typed in Notion'
	await texts.save('n', lines('Typed here'), rev)
	expect(page.markdown.split('\n\n').sort()).toEqual(['Typed here', 'Typed in Notion'])
})

it('goes on saving after one that failed', async () => {
	const { page, texts } = note()
	const { doc, rev } = await texts.read('n')
	page.down = 1
	await expect(texts.save('n', titled(doc, 'A'), rev)).rejects.toThrow('offline')
	await texts.save('n', titled(doc, 'AB'), rev)
	expect(page.markdown).toBe(PAGE.replace('Plan', 'AB'))
})

it('puts back a subpage that was deleted here, and says so', async () => {
	const { page, texts, said } = note()
	const { doc, rev } = await texts.read('n')
	const d = doc as Doc
	const saved = await texts.save('n', { ...d, content: d.content.slice(0, -1) }, rev)
	expect(page.markdown).toBe(PAGE)
	expect(said).toHaveLength(1)
	const now = await texts.read('n')
	expect(now.rev).toBeGreaterThan(saved.rev)
	expect((now.doc as Doc).content).toHaveLength(3)
})
