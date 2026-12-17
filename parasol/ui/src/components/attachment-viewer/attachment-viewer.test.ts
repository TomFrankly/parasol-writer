// AttachmentViewer: a file drawn by what its bytes are, never by its name. A page shows as its
// source and opens in a tab as text; a scripted SVG is cleaned; a program is a download only.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import AttachmentViewer from './attachment-viewer.svelte'

const PAGE = '<!doctype html><h1>Pay now</h1><script>parent.ran = 1</script>'
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" onload="parent.ran=1"><script>parent.ran=1</script><rect width="4" height="4"/><foreignObject><iframe src="https://example.com"></iframe></foreignObject></svg>'
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d])

/** Every blob given an object URL, by its URL. */
const made = new Map<string, Blob>()
const read = (blob: Blob) =>
	new Promise<string>((resolve) => {
		const r = new FileReader()
		r.onload = () => resolve(r.result as string)
		r.readAsText(blob)
	})

beforeEach(() => {
	made.clear()
	URL.createObjectURL = (b: Blob | MediaSource) => {
		const url = `blob:test/${made.size + 1}`
		made.set(url, b as Blob)
		return url
	}
	URL.revokeObjectURL = () => {}
})
afterEach(() => {
	cleanup()
	vi.restoreAllMocks()
})

const viewer = (container: HTMLElement) => container.querySelector<HTMLElement>('.parasol-attachment')!

describe('AttachmentViewer', () => {
	it('shows an HTML page as its source, and opens it in a tab as text', async () => {
		const open = vi.spyOn(window, 'open').mockImplementation(() => null)
		const { container } = render(AttachmentViewer, { file: new Blob([PAGE], { type: 'text/html' }), name: 'Invoice.html' })
		await waitFor(() => expect(viewer(container).dataset.show).toBe('text'))
		expect(container.querySelector('pre')!.textContent).toBe(PAGE)
		expect(container.querySelector('h1')).toBeNull()
		await fireEvent.click(screen.getByRole('button', { name: 'Open in New Tab' }))
		const url = open.mock.calls[0][0] as string
		expect(made.get(url)!.type).toBe('text/plain;charset=utf-8')
	})

	it('shows a page named as a picture or a PDF as text, never as one', async () => {
		for (const name of ['Photo.png', 'Report.pdf']) {
			const { container } = render(AttachmentViewer, { file: new Blob([PAGE], { type: 'image/png' }), name })
			await waitFor(() => expect(viewer(container).dataset.show).toBe('text'))
			expect(container.querySelector('img, iframe')).toBeNull()
			cleanup()
		}
	})

	it('cleans a scripted SVG before it shows', async () => {
		const { container } = render(AttachmentViewer, { file: new Blob([SVG], { type: 'image/svg+xml' }), name: 'Drawing.svg' })
		await waitFor(() => expect(viewer(container).dataset.show).toBe('svg'))
		const src = container.querySelector('img')!.getAttribute('src')!
		const shown = made.get(src)!
		expect(shown.type).toBe('image/svg+xml')
		const text = await read(shown)
		expect(text).toContain('<rect')
		expect(text).not.toMatch(/script|onload|foreignObject|iframe/i)
	})

	it('shows a picture, with Open in New Tab', async () => {
		const { container } = render(AttachmentViewer, { file: new Blob([PNG]), name: 'photo' })
		await waitFor(() => expect(viewer(container).dataset.show).toBe('image'))
		expect(made.get(container.querySelector('img')!.getAttribute('src')!)!.type).toBe('image/png')
		expect(screen.getByRole('button', { name: 'Open in New Tab' })).toBeInTheDocument()
	})

	it('offers a program only as a download, of its own bytes', async () => {
		const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
		const { container } = render(AttachmentViewer, { file: new Blob(['MZ\u0090\u0000\u0003']), name: 'Setup.exe' })
		await waitFor(() => expect(viewer(container).dataset.show).toBe('file'))
		expect(screen.queryByRole('button', { name: 'Open in New Tab' })).toBeNull()
		expect(screen.getByText('EXE file · 1 KB')).toBeInTheDocument()
		await fireEvent.click(screen.getByRole('button', { name: 'Download' }))
		const a = click.mock.instances[0] as unknown as HTMLAnchorElement
		expect(a.download).toBe('Setup.exe')
		expect(made.get(a.getAttribute('href')!)!.type).toBe('application/octet-stream')
	})

	it('says when a long text file shows only its start', async () => {
		const { container } = render(AttachmentViewer, { file: new Blob(['one\ntwo\nthree\nfour\n']), name: 'build.log', previewBytes: 9 })
		await waitFor(() => expect(viewer(container).dataset.show).toBe('text'))
		expect(container.querySelector('pre')!.textContent).toBe('one\ntwo\n')
		expect(screen.getByText('Showing the start of the file. Download it to see the rest.')).toBeInTheDocument()
	})
})
