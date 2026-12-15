import { describe, expect, it, vi } from 'vitest'
import { createToaster } from '@parasolui/ui/toast'
import { lazy } from './lazy.svelte'
import { openLater } from './open-later'

describe('openLater', () => {
	it('opens at once when the code is in, and after the load when it is not', async () => {
		const code = lazy(async () => 'dialog', 'Settings')
		const open = vi.fn()
		const first = openLater(code, open)
		expect(open).not.toHaveBeenCalled()
		await expect(first).resolves.toBe(true)
		expect(open).toHaveBeenCalledWith('dialog')
		void openLater(code, open)
		expect(open).toHaveBeenCalledTimes(2)
	})

	it('says it did not load with Try again, once however often it is asked, and Try again opens it', async () => {
		let fail = true
		const code = lazy(async () => {
			if (fail) throw new Error('offline')
			return 'dialog'
		}, 'Settings')
		const toaster = createToaster()
		const error = vi.spyOn(toaster, 'error')
		const open = vi.fn()
		await expect(openLater(code, open, { toaster })).resolves.toBe(false)
		await openLater(code, open, { toaster })
		expect(open).not.toHaveBeenCalled()
		expect(error).toHaveBeenCalledTimes(1)
		const [title, options] = error.mock.calls[0] as [string, { action: { label: string; onClick: () => void } }]
		expect(title).toBe("Settings didn't load")
		expect(options.action.label).toBe('Try again')
		fail = false
		options.action.onClick()
		await vi.waitFor(() => expect(open).toHaveBeenCalledWith('dialog'))
	})

	it('only logs the failure without a toaster', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {})
		const code = lazy(async () => Promise.reject(new Error('offline')), 'Settings')
		await expect(openLater(code, () => {})).resolves.toBe(false)
		expect(log).toHaveBeenCalled()
		log.mockRestore()
	})
})
