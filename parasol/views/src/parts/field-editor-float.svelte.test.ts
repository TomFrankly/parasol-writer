// An app's ref editor (setRefEditor) floats over the cell as Parasol UI's own pickers do, so opening it
// never makes the row taller: it is drawn inside the absolutely placed .dv-choose.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import type { Component } from 'svelte'
import CellEditor from './CellEditor.svelte'
import { setRefEditor, type RefEditorProps } from './ref-editor'
import type { Field, Value } from '../core/model'

afterEach(() => {
	cleanup()
	setRefEditor(null)
})

// The smallest app editor: a tall box, as a list of things to pick from would be.
const Tall = ((anchor: Comment) => {
	const el = document.createElement('div')
	el.className = 'app-tall-editor'
	anchor.before(el)
}) as unknown as Component<RefEditorProps>

const props = (field: Field) => ({ field, value: null as Value, oncommit: vi.fn(), oncancel: vi.fn() })

describe("an app's ref editor", () => {
	it('floats over the cell, inside .dv-choose', () => {
		setRefEditor(Tall)
		const { container } = render(CellEditor, props({ id: 'project', name: 'Project', type: 'ref' }))
		expect(container.querySelector('.dv-choose > .app-tall-editor')).toBeTruthy()
	})
	it('is only for a ref: another field keeps its own editor', () => {
		setRefEditor(Tall)
		const { container } = render(CellEditor, props({ id: 'note', name: 'Note', type: 'text', plain: true }))
		expect(container.querySelector('.app-tall-editor')).toBeNull()
		expect(container.querySelector('[data-testid="app-editor"]')).toBeNull()
	})
	it('a ref with no app editor is typed, with no floating box', () => {
		const { container } = render(CellEditor, props({ id: 'project', name: 'Project', type: 'ref' }))
		expect(container.querySelector('.dv-choose')).toBeNull()
	})
})
