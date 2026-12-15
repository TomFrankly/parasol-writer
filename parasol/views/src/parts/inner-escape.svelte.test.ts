// Escape in a dialog that holds a row's page (ViewHost's modal, the centre peek): the dialog closes
// unless something in the page took the key, and a key taken earlier never counts for a later press.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import Fixture from './InnerEscapeFixture.test.svelte'
import { innerEscape } from './inner-escape'

afterEach(cleanup)

const escape = (el: Element) => fireEvent.keyDown(el, { key: 'Escape' })
const isOpen = () => screen.queryByTestId('dialog')?.getAttribute('data-state') === 'open'
const closed = () => waitFor(() => expect(isOpen()).toBe(false))

async function opened() {
	render(Fixture)
	await waitFor(() => expect(isOpen()).toBe(true))
}

describe('a dialog with a page inside (inner-escape)', () => {
	it('closes on a plain Escape from inside the page', async () => {
		await opened()
		await escape(screen.getByTestId('plain'))
		await closed()
	})

	it('closes on Escape from its own Close button, outside the page', async () => {
		await opened()
		await escape(screen.getByRole('button', { name: 'Close' }))
		await closed()
	})

	it('stays open when something in the page took the Escape', async () => {
		await opened()
		await escape(screen.getByTestId('takes'))
		await new Promise((r) => setTimeout(r, 20))
		expect(isOpen()).toBe(true)
		// The next plain Escape closes it.
		await escape(screen.getByTestId('plain'))
		await closed()
	})

	it('an Escape prevented and stopped inside leaves the next Escape from outside the page alone', async () => {
		await opened()
		await escape(screen.getByTestId('stops'))
		await new Promise((r) => setTimeout(r, 20))
		expect(isOpen()).toBe(true)
		await escape(screen.getByRole('button', { name: 'Close' }))
		await closed()
	})
})

describe('innerEscape', () => {
	// The same rule without a dialog: what the dialog's handler is told, press by press.
	function box() {
		const el = document.createElement('div')
		const inner = el.appendChild(document.createElement('input'))
		const outside = document.createElement('button')
		document.body.append(el, outside)
		const esc = innerEscape()
		const off = esc.attach(el)
		// As bits-ui does: hear the key on the document and hand the dialog a copy.
		let kept: boolean | null = null
		const hear = (e: KeyboardEvent) => {
			const copy = new KeyboardEvent(e.type, { key: e.key, cancelable: true })
			esc.onEscapeKeydown(copy)
			kept = copy.defaultPrevented
		}
		document.addEventListener('keydown', hear)
		const press = (on: Element) => {
			kept = null
			on.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
			return kept
		}
		const done = () => (off(), document.removeEventListener('keydown', hear), el.remove(), outside.remove())
		return { inner, outside, press, done }
	}

	it('keeps the dialog open only for the press that was prevented', () => {
		const b = box()
		const take = (e: Event) => e.preventDefault()
		b.inner.addEventListener('keydown', take)
		expect(b.press(b.inner)).toBe(true)
		b.inner.removeEventListener('keydown', take)
		expect(b.press(b.inner)).toBe(false)
		b.done()
	})

	it('forgets a press the page took that was stopped before the dialog heard it', () => {
		const b = box()
		b.inner.addEventListener('keydown', (e) => e.preventDefault())
		// Stopped between the page and the document: the dialog hears nothing.
		const stop = (e: Event) => e.stopPropagation()
		document.body.addEventListener('keydown', stop)
		expect(b.press(b.inner)).toBe(null)
		document.body.removeEventListener('keydown', stop)
		// From outside the page: nothing in the page took this one.
		expect(b.press(b.outside)).toBe(false)
		b.done()
	})
})
