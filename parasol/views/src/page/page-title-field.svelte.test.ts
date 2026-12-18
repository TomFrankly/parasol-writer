// PageTitleField: the page's title typed in place (PageShell's), and its muted one-line subtitle.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { TitleFlow } from '@parasolui/editor/title-flow'
import PageTitleField from './PageTitleField.svelte'
import PageShell from './PageShell.svelte'
import { createRawSnippet } from 'svelte'

afterEach(cleanup)

const field = () => screen.getByRole('textbox') as HTMLTextAreaElement
const paste = (el: HTMLElement, text: string) => {
	const e = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent
	Object.defineProperty(e, 'clipboardData', { value: { getData: () => text } })
	el.dispatchEvent(e)
	return e
}

describe('PageTitleField', () => {
	it('is the page title: unboxed, its placeholder Untitled, named Title, a Heading 1 unless a whole page', () => {
		const { unmount } = render(PageTitleField, { value: '' })
		expect(field().getAttribute('aria-label')).toBe('Title')
		expect(field().placeholder).toBe('Untitled')
		expect(field().dataset.size).toBe('h1')
		expect(field().hasAttribute('data-focus-park')).toBe(true)
		unmount()
		render(PageTitleField, { value: 'Plans', size: 'page' })
		expect(field().dataset.size).toBe('page')
		const css = readFileSync(resolve(__dirname, 'PageTitleField.svelte'), 'utf8')
		expect(css).toMatch(/font-size: var\(--parasol-type-page-h1\)/)
		expect(css).toMatch(/\[data-size='page'\] \{\s*font-size: var\(--parasol-type-page-title\)/)
		expect(css).toMatch(/font-family: var\(--parasol-editor-font\)/)
	})

	it('takes its keys from the flow: Enter starts the text under it with what follows the caret', async () => {
		const flow = new TitleFlow()
		const enter = vi.fn()
		flow.join({ enter, down: () => {}, start: () => {} })
		render(PageTitleField, { value: 'Hello world', flow })
		const el = field()
		expect(flow.field).toBe(el)
		el.setSelectionRange(5, 5)
		await fireEvent.keyDown(el, { key: 'Enter' })
		expect(enter).toHaveBeenCalledWith('world')
		expect(el.value).toBe('Hello')
	})

	it("runs the host's onkeydown first, which keeps a key with preventDefault", async () => {
		const flow = new TitleFlow()
		const enter = vi.fn()
		flow.join({ enter, down: () => {}, start: () => {} })
		render(PageTitleField, { value: 'Hi', flow, onkeydown: (e: KeyboardEvent) => e.preventDefault() })
		await fireEvent.keyDown(field(), { key: 'Enter' })
		expect(enter).not.toHaveBeenCalled()
	})

	it('a subtitle is a muted line: Enter never breaks it, a pasted text comes in as one line, and it never takes the flow', async () => {
		const flow = new TitleFlow()
		const enter = vi.fn()
		flow.join({ enter, down: () => {}, start: () => {} })
		render(PageTitleField, { value: '', variant: 'subtitle', flow })
		const el = field()
		expect(el.getAttribute('aria-label')).toBe('Subtitle')
		expect(el.placeholder).toBe('')
		expect(el.dataset.variant).toBe('subtitle')
		expect(flow.field).toBeNull()
		const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
		el.dispatchEvent(key)
		expect(key.defaultPrevented).toBe(true)
		expect(enter).not.toHaveBeenCalled()
		expect(paste(el, 'one\ntwo').defaultPrevented).toBe(true)
		expect(el.value).toBe('one two')
	})

	it('a subtitle is a Heading 3 on one line unless size is body: the text’s size, wrapping, its keys the same', async () => {
		const css = readFileSync(resolve(__dirname, 'PageTitleField.svelte'), 'utf8')
		expect(css).toMatch(/\[data-variant='subtitle'\] \{[^}]*font-size: var\(--parasol-type-page-h3\);[^}]*white-space: nowrap/)
		expect(css).toMatch(/\[data-variant='subtitle'\]\[data-size='body'\] \{[^}]*font-size: var\(--parasol-type-page-body\);[^}]*white-space: pre-wrap;\s*overflow-wrap: anywhere/)
		const { unmount } = render(PageTitleField, { value: '', variant: 'subtitle' })
		expect(field().dataset.size).toBe('h1')
		unmount()
		render(PageTitleField, { value: '', variant: 'subtitle', size: 'body', label: 'Preview text' })
		const el = field()
		expect(el.dataset.size).toBe('body')
		const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
		el.dispatchEvent(key)
		expect(key.defaultPrevented).toBe(true)
		expect(paste(el, 'one\ntwo').defaultPrevented).toBe(true)
		expect(el.value).toBe('one two')
	})

	it("is PageShell's title, sized by the page: a Heading 1 beside a view, a step over it as a whole page", () => {
		const bar = createRawSnippet(() => ({ render: () => '<span>bar</span>' }))
		const { unmount } = render(PageShell, { props: { title: 'A page', bar } })
		const t = screen.getByTestId('page-title') as HTMLTextAreaElement
		expect(t.classList.contains('dv-title-field')).toBe(true)
		expect(t.classList.contains('parasol-page-title-field')).toBe(true)
		expect(t.value).toBe('A page')
		expect(t.dataset.size).toBe('h1')
		unmount()
		render(PageShell, { props: { title: 'A page', bar, full: true } })
		expect((screen.getByTestId('page-title') as HTMLElement).dataset.size).toBe('page')
	})
})
