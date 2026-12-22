// The views' toolbar draws a hidden sidebar's button (in a DesktopShell) unless the app turns it
// off with ViewHost's `sidebarToggle={false}`, for an app with its own way back to the sidebar.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { tick } from 'svelte'
import Fixture from './ShellToggleFixture.test.svelte'
import { loadAll } from './load-all'

beforeAll(loadAll)
afterEach(cleanup)

const toggles = (c: HTMLElement) => c.querySelectorAll('[data-testid="toolbar"] .parasol-sidebar-show-button').length

describe('the toolbar’s sidebar button', () => {
	it('shows while the sidebar is hidden, and not with sidebarToggle off', async () => {
		const on = render(Fixture)
		await tick()
		expect(toggles(on.container)).toBe(1)
		cleanup()
		const off = render(Fixture, { props: { sidebarToggle: false } })
		await tick()
		expect(off.container.querySelector('[data-testid="toolbar"]')).not.toBeNull()
		expect(toggles(off.container)).toBe(0)
	})
})
