// Reload, where the view's code is gone after a deploy: what the app gave `beforeReload` is saved
// first, and a save that fails keeps the page. The same holds for every Reload the views offer.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render } from '@testing-library/svelte'
import { describe, expect, it, vi } from 'vitest'
import { beforeReload, lazy } from '@parasolui/ui/lazy'
import LoadFailed from './LoadFailed.svelte'

const reload = vi.hoisted(() => vi.fn())
vi.mock('@parasolui/ui/lazy', async (original) => {
	const real = await original<typeof import('@parasolui/ui/lazy')>()
	return { ...real, reloadPage: (o = {}) => real.reloadPage({ ...o, reload }) }
})

describe('Reload', () => {
	it('saves first, and says so; a save that fails keeps the page, with Retry', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {})
		const save = vi.fn().mockRejectedValueOnce(new Error('No room')).mockResolvedValue(undefined)
		const off = beforeReload(save)
		const code = { ...lazy(async () => 1, 'Panel'), reload: true }
		const { getByTestId } = render(LoadFailed, { props: { code, what: 'This panel' } })
		const button = getByTestId('load-reload')
		expect(getByTestId('load-failed')).toHaveTextContent('your changes are saved first')
		button.click()
		await vi.waitFor(() => expect(button).toHaveTextContent('Retry'))
		expect(getByTestId('load-failed')).toHaveTextContent('Couldn’t save your changes')
		expect(reload).not.toHaveBeenCalled()
		button.click()
		await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce())
		expect(save).toHaveBeenCalledTimes(2)
		off()
		log.mockRestore()
	})
	it('nothing in the views reloads the page without it', () => {
		const src = join(import.meta.dirname, '..')
		const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.(ts|svelte)$/.test(f) && !f.includes('.test.'))
		expect(files.length).toBeGreaterThan(100)
		expect(files.filter((f) => /location\.reload\(/.test(readFileSync(join(src, f), 'utf8')))).toEqual([])
	})
})
