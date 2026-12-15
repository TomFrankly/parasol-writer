// The rich text field and the date panel load the first time they're needed. Until one is drawn, the
// edit holds the focus: Esc drops it as the editor's own Esc would, and no key reaches the view
// behind it (where ⌘A or Delete would act on the cells).
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import type { Field } from '../core/model'
import CellEditor from './CellEditor.svelte'

afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'notes', name: 'Notes', type: 'text' },
	{ id: 'due', name: 'Due', type: 'date' },
]

describe('an editor that is still loading', () => {
	for (const field of FIELDS) {
		it(`${field.type}: holds the focus, keeps keys from the view, and Esc drops the edit`, () => {
			const oncancel = vi.fn()
			const oncommit = vi.fn()
			const outside = vi.fn()
			document.addEventListener('keydown', outside)
			render(CellEditor, { field, value: null, oncommit, oncancel })
			const holder = screen.getByTestId('editor-loading')
			expect(holder).toHaveFocus()
			holder.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true }))
			holder.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
			expect(outside).not.toHaveBeenCalled()
			expect(oncancel).not.toHaveBeenCalled()
			holder.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
			expect(oncancel).toHaveBeenCalledOnce()
			expect(oncommit).not.toHaveBeenCalled()
			document.removeEventListener('keydown', outside)
		})
	}
})
