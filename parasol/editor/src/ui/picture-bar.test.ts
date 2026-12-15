// A picture's bar in the page editor: Caption, Alt text in a flyout, Download; off by default.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, cleanup, fireEvent, screen } from '@testing-library/svelte'
import { flushSync, tick } from 'svelte'
import PageEditor from './PageEditor.svelte'
import type { PageEditorHandle } from './history.svelte'
import { fromMarkdown, toMarkdown } from '../markdown'
import { schema } from '../presets/page'
import { undo } from '../extensions/history'

const PAGE = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }, { type: 'image', attrs: { src: 'https://pictures.test/a.png', alt: '' } }] }

afterEach(() => cleanup())

function open(props: Record<string, unknown> = {}) {
	let handle: PageEditorHandle | undefined
	const r = render(PageEditor, { props: { doc: PAGE, onchange: vi.fn(), onready: (h: PageEditorHandle) => (handle = h), ...props } })
	flushSync()
	const picture = () => handle!.view.state.doc.child(1)
	return { ...r, handle: handle!, picture }
}

describe('the picture bar', () => {
	it('is off by default: the lone Caption button, as before', () => {
		const { container } = open()
		expect(container.querySelector('.ref-picture-caption-button')).not.toBeNull()
		expect(screen.queryByTestId('picture-bar')).toBeNull()
	})

	it('offers Caption, Add alt text and Download', () => {
		const { container } = open({ pictureBar: true })
		expect(container.querySelector('.ref-picture-caption-button')).toBeNull()
		const bar = screen.getByTestId('picture-bar')
		expect(bar.hasAttribute('data-picture-bar')).toBe(true)
		expect([...bar.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Caption', 'Add alt text', 'Download'])
	})

	it('Caption opens the field under the picture, and leaves the bar while there is one', async () => {
		const { container, handle } = open({ pictureBar: true })
		await fireEvent.click(screen.getByTestId('picture-bar-caption'))
		const field = container.querySelector('.ref-caption') as HTMLElement
		expect(field.hidden).toBe(false)
		handle.view.dispatch(handle.view.state.tr.setNodeMarkup(4, null, { ...handle.view.state.doc.child(1).attrs, caption: 'Kept' }))
		await tick()
		expect(screen.queryByTestId('picture-bar-caption')).toBeNull()
	})

	it('Alt text is written in a flyout: Enter keeps it as one undo step, and it goes into the Markdown', async () => {
		const { handle, picture } = open({ pictureBar: true })
		await fireEvent.click(screen.getByTestId('picture-bar-alt'))
		const field = (await screen.findByTestId('picture-alt-field')) as HTMLTextAreaElement
		expect(field.value).toBe('')
		await fireEvent.input(field, { target: { value: '  A red [square]  ' } })
		await fireEvent.keyDown(field, { key: 'Enter' })
		expect(picture().attrs.alt).toBe('A red [square]')
		await tick()
		expect(screen.getByTestId('picture-bar-alt').getAttribute('aria-label')).toBe('Edit alt text')
		const md = toMarkdown(handle.view.state.doc)
		expect(md).toContain('![A red \\[square\\]](https://pictures.test/a.png)')
		expect(fromMarkdown(md, schema).child(1).attrs.alt).toBe('A red [square]')
		undo(handle.view.state, handle.view.dispatch, handle.view)
		expect(picture().attrs.alt).toBe('')
	})

	it('Escape leaves the alt text as it was', async () => {
		const { picture } = open({ pictureBar: true })
		await fireEvent.click(screen.getByTestId('picture-bar-alt'))
		const field = (await screen.findByTestId('picture-alt-field')) as HTMLTextAreaElement
		await fireEvent.input(field, { target: { value: 'Not this' } })
		await fireEvent.keyDown(field, { key: 'Escape' })
		await tick()
		expect(picture().attrs.alt).toBe('')
	})

	it('on a read-only page, only Download works', async () => {
		const { container } = open({ pictureBar: true, readOnly: true })
		await fireEvent.pointerEnter(container.querySelector('.ref-picture-frame')!)
		await tick()
		expect((screen.getByTestId('picture-bar-alt') as HTMLButtonElement).disabled).toBe(true)
		expect((screen.getByTestId('picture-bar-caption') as HTMLButtonElement).disabled).toBe(true)
		expect((screen.getByTestId('picture-bar-download') as HTMLButtonElement).disabled).toBe(false)
	})
})
