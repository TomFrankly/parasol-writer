// The press that opened a menu (a row's grip, a trigger held down) let go over an item
// ran it (Duplicate ran by accident). A release runs an item only when its press began in the menu.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { tick } from 'svelte'
import Fixture from './ReleaseFixture.test.svelte'
import { onlyOwnPresses } from '../../openMenu'

afterEach(cleanup)

/** jsdom has no PointerEvent; a MouseEvent named pointerup carries what the menu reads. */
const pointer = (type: string, el: Element) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }))

describe('a menu item and the release of the press that opened it', () => {
	it('does nothing on a release whose press began outside the menu', async () => {
		const onselect = vi.fn()
		render(Fixture, { onselect })
		await tick()
		const item = await screen.findByTestId('duplicate')
		pointer('pointerup', item)
		await tick()
		expect(onselect).not.toHaveBeenCalled()
	})

	it('still runs on a click in the menu', async () => {
		const onselect = vi.fn()
		render(Fixture, { onselect })
		await tick()
		const item = await screen.findByTestId('duplicate')
		pointer('pointerdown', item)
		pointer('pointerup', item)
		item.click()
		await tick()
		expect(onselect).toHaveBeenCalledTimes(1)
	})
})

describe('onlyOwnPresses', () => {
	it('prevents a release with no press in the list, and lets one through after a press', () => {
		const list = document.createElement('div')
		const row = list.appendChild(document.createElement('div'))
		document.body.append(list)
		const stop = onlyOwnPresses(list)
		const up = () => {
			const e = new MouseEvent('pointerup', { bubbles: true, cancelable: true })
			row.dispatchEvent(e)
			return e.defaultPrevented
		}
		expect(up()).toBe(true)
		row.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
		expect(up()).toBe(false)
		stop()
		list.remove()
	})
})
