// MasterDetail stacked: the open detail is a history entry of its own, after a full-window
// DesktopShell's pushed page, so the browser's Back goes detail → list → home.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { render, cleanup } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import Fixture from './MasterDetailHistoryFixture.test.svelte'

// jsdom lays nothing out: give the component a phone's width so it stacks.
beforeAll(() => Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 393 }))
afterAll(() => delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth)
afterEach(() => cleanup())

const popped = () => new Promise<void>((done) => addEventListener('popstate', () => done(), { once: true }))

describe('MasterDetail history', () => {
	it('inside a shell whose pushes are entries, opening adds one and Back closes the detail', async () => {
		const { component } = render(Fixture)
		const before = history.length
		flushSync(() => component.setOpen(true))
		expect(history.length).toBe(before + 1)
		expect(history.state?.parasolDetail).toBeTruthy()
		const back = popped()
		history.back()
		await back
		flushSync()
		expect(component.isOpen()).toBe(false)
	})

	it('closing it (the app’s Back) takes its entry off again', async () => {
		const { component } = render(Fixture)
		flushSync(() => component.setOpen(true))
		const back = popped()
		flushSync(() => component.setOpen(false))
		await back
		expect(history.state?.parasolDetail).toBeFalsy()
	})

	it('adds nothing outside such a shell, or with history={false}', () => {
		for (const props of [{ inShell: false }, { history: false }]) {
			const { component, unmount } = render(Fixture, { props })
			const before = history.length
			flushSync(() => component.setOpen(true))
			expect(history.length).toBe(before)
			unmount()
		}
	})
})
