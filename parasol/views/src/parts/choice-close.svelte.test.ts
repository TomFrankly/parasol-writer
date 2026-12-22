// A choice picked in a cell editor that goes away at once (a row page's property): the picker's
// focusout comes after the editor is gone, and must not read the editor's state then (Svelte
// warns `derived_inert`).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { tick } from 'svelte'
import Fixture from './CellEditorClosesFixture.test.svelte'
import type { Field } from '../core/model'
import { pickedText } from '../core/types'

/** As a browser does, and jsdom doesn't: a focused element taken out of the page blurs first, while it is still in it. */
function blurOnRemove() {
	const remove = Element.prototype.remove
	vi.spyOn(Element.prototype, 'remove').mockImplementation(function (this: Element) {
		const at = document.activeElement
		if (at && at !== document.body && this.contains(at)) at.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
		remove.call(this)
	})
}

afterEach(() => {
	cleanup()
	vi.restoreAllMocks()
})

const status: Field = {
	id: 'status',
	name: 'Status',
	type: 'choice',
	options: [
		{ id: 'todo', label: 'Todo' },
		{ id: 'done', label: 'Done' },
	],
}

describe('a choice picked in an editor that closes on the pick', () => {
	it('keeps the choice, and the focusout after the editor is gone warns nothing', async () => {
		const warn = vi.spyOn(console, 'warn')
		blurOnRemove()
		render(Fixture, { field: status, value: 'todo' })
		const picker = screen.getByTestId('choice-editor')
		const field = picker.querySelector('input')!
		await fireEvent.input(field, { target: { value: 'Done' } })
		await fireEvent.keyDown(field, { key: 'Enter' })
		await tick()
		expect(screen.getByTestId('kept').textContent).toBe(pickedText(['done']))
		expect(screen.queryByTestId('choice-editor')).toBeNull()
		expect(picker.isConnected).toBe(false)
		expect(warn.mock.calls.flat().join(' ')).not.toMatch(/derived_inert/)
	})
})
