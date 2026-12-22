// A list's Title lines: with Lines on Auto, the most lines a title takes before it ends in "…"
// (ListRows.titleLines 1, 2 or 3; unset, as many as it needs). Rows of set lines keep Wrap titles.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import LayoutOptions from '../toolbar/LayoutOptions.svelte'
import { ViewModel } from '../view-model.svelte'
import ViewHost from '../ViewHost.svelte'
import { MemorySource } from '../sources/memory.svelte'
import { listRows, makeView, type Field, type ListRows } from '../core'
import { loadAll } from '../load-all'

beforeAll(loadAll)
afterEach(cleanup)

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'tag', name: 'Tag', type: 'text', plain: true },
]
const src = () => new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'A title long enough to wrap onto more than one line', tag: 'Work' } }])
const view = (list: ListRows) => makeView(FIELDS, { kind: 'list', list })

describe('Title lines', () => {
	it('is the view’s own on Auto; rows of set lines wrap a title to two at most', () => {
		expect(listRows(view({ titleLines: 3 })).titleLines).toBe(3)
		expect(listRows(view({ titleLines: 3, lines: 2 })).titleLines).toBe(2)
		expect(listRows(view({ titleLines: 3, inline: true })).titleLines).toBe(2)
		expect(listRows(view({})).titleLines).toBe(1)
	})

	it('clamps a title on Auto to its lines, and leaves it whole when unset', async () => {
		const s = src()
		render(ViewHost, { source: s, view: view({ titleLines: 3 }) })
		const title = (await screen.findAllByTestId('title-text'))[0]
		expect(title).toHaveClass('clamp')
		expect(title.style.getPropertyValue('-webkit-line-clamp')).toBe('3')
		cleanup()
		render(ViewHost, { source: s, view: view({}) })
		expect((await screen.findAllByTestId('title-text'))[0]).not.toHaveClass('clamp')
	})

	it('is set in Layout settings under Lines while Lines is Auto; picking one closes the menu', async () => {
		const s = src()
		const v = $state(view({}))
		const vm = new ViewModel(s, v)
		render(LayoutOptions, { vm })
		expect(screen.getByTestId('list-title-max')).toHaveTextContent('Auto')
		await fireEvent.click(screen.getByTestId('list-title-max'))
		await fireEvent.click(await screen.findByTestId('list-title-max-2'))
		flushSync()
		expect(v.list?.titleLines).toBe(2)
		expect(screen.queryByTestId('list-title-max-3')).toBeNull()
		expect(screen.getByTestId('list-title-max')).toHaveTextContent('2 lines')
		await fireEvent.click(screen.getByTestId('list-title-max'))
		await fireEvent.click(await screen.findByTestId('list-title-max-auto'))
		flushSync()
		expect(v.list?.titleLines).toBeUndefined()
		// Lines set: Wrap titles in its place, on for any title of more than one line.
		v.list = { ...v.list, titleLines: 3, lines: 2 }
		flushSync()
		expect(screen.queryByTestId('list-title-max')).toBeNull()
		expect(screen.getByTestId('list-title-lines')).toBeChecked()
	})
})
