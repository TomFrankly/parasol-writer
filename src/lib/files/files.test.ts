// SVG cleaning needs a DOM: it's covered in the browser (e2e/file-safety.spec.ts).
import { describe, expect, it } from 'vitest'
import { INERT_TYPES, opensInTab, showFile, textPreview } from '@parasolui/uploads/show'
import { takeFile } from './take'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89])
const PDF = '%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'
const PAGE = '<!doctype html><script>parent.steal(localStorage)</script>'
/** An MP4 whose brand is mp42, as most .m4a files from Apple apps are. */
const M4A = new Uint8Array([0, 0, 0, 0x18, ...'ftypmp42'.split('').map((c) => c.charCodeAt(0)), 0, 0, 0, 0])
const MP3 = new Uint8Array([...'ID3'.split('').map((c) => c.charCodeAt(0)), 4, 0, 0, 0, 0, 0, 0])

const blob = (data: BlobPart, type = '') => new Blob([data], { type })

describe('showFile: how a file shows, from its bytes', () => {
	it('shows a picture, a PDF and a recording as what their bytes are', async () => {
		expect(await showFile(blob(PNG), 'a.png')).toMatchObject({ as: 'image', blob: { type: 'image/png' } })
		expect(await showFile(blob(PDF), 'Report.pdf')).toMatchObject({ as: 'pdf', blob: { type: 'application/pdf' } })
		expect(await showFile(blob(MP3), 'Song.mp3')).toMatchObject({ as: 'audio', blob: { type: 'audio/mpeg' } })
		expect(await showFile(blob(M4A), 'Memo.mp4')).toMatchObject({ as: 'video', blob: { type: 'video/mp4' } })
	})

	it('never types a page as a page: its source shows as text, whatever the browser said', async () => {
		const shown = await showFile(blob(PAGE, 'text/html'), 'Invoice.html')
		expect(shown.as).toBe('text')
		expect(shown.blob.type).toBe('text/plain;charset=utf-8')
		for (const name of ['x.xhtml', 'x.xml', 'x.htm', 'x.js']) expect((await showFile(blob(PAGE, 'application/xhtml+xml'), name)).blob.type).toBe('text/plain;charset=utf-8')
	})

	it('goes by the bytes, not the name: a page named .png or .pdf is not shown as one', async () => {
		expect((await showFile(blob(PAGE, 'image/png'), 'photo.png')).as).toBe('text')
		expect((await showFile(blob(PAGE, 'application/pdf'), 'Report.pdf')).as).toBe('text')
		expect((await showFile(blob(PNG, 'text/html'), 'page.html')).as).toBe('image')
	})

	it('anything else is only for downloading', async () => {
		const shown = await showFile(blob(new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 0xff, 0xff])), 'setup.exe')
		expect(shown).toMatchObject({ as: 'file', blob: { type: 'application/octet-stream' } })
		expect(opensInTab(shown.as)).toBe(false)
		expect(opensInTab('pdf')).toBe(true)
	})

	it('every blob it makes has one of the inert types', async () => {
		const files: [BlobPart, string][] = [[PNG, 'a.png'], [PDF, 'a.pdf'], [PAGE, 'a.html'], [MP3, 'a.mp3'], [M4A, 'a.m4a'], [new Uint8Array([0, 1, 2, 0xfe]), 'a.bin']]
		for (const [data, name] of files) expect(INERT_TYPES).toContain((await showFile(blob(data, 'text/html'), name)).blob.type)
	})

	it('a long text file previews its start, cut at a line', async () => {
		const line = 'x'.repeat(99) + '\n'
		const { text, more } = await textPreview(blob(line.repeat(4000)))
		expect(more).toBe(true)
		expect(text.endsWith('\n')).toBe(true)
		expect((await textPreview(blob('short'))).more).toBe(false)
	})
})

describe('takeFile: what a note keeps', () => {
	it('keeps a picture, a PDF and a recording under their own names', async () => {
		expect((await takeFile(new File([PNG], 'Red square.png'))).name).toBe('Red square.png')
		expect((await takeFile(new File([PDF], 'Report.pdf'))).type).toBe('application/pdf')
		// An .m4a stays an .m4a, though its bytes say MP4.
		expect((await takeFile(new File([M4A], 'Memo.m4a'))).name).toBe('Memo.m4a')
	})

	it('turns away a file whose name claims a kind its bytes aren’t', async () => {
		await expect(takeFile(new File([PAGE], 'photo.png'))).rejects.toThrow('“photo.png” isn’t really a PNG file')
		await expect(takeFile(new File([PAGE], 'Report.pdf'))).rejects.toThrow('isn’t really a PDF file')
	})

	it('keeps any other file as it is, under a safe name, never typed to run', async () => {
		const page = await takeFile(new File([PAGE], 'Invoice.html', { type: 'text/html' }))
		expect(page.name).toBe('Invoice.html')
		expect(page.type).not.toBe('text/html')
		const other = await takeFile(new File([new Uint8Array([0, 1, 2, 0xfe])], '../../evil‮.cad'))
		expect(other.name).toBe('evil.cad')
		expect(other.type).toBe('application/octet-stream')
	})

	it('turns away an empty file', async () => {
		await expect(takeFile(new File([], 'empty.png'))).rejects.toThrow('is empty')
	})
})
