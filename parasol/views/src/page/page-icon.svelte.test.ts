// A page's icon in PageShell: Add icon over the title while the page has none, opening the
// IconPicker; a click on the icon opens it to change or remove it; without `onicon` it's drawn alone.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte'
import Fixture from './PageShellFixture.test.svelte'
import { clearRecentIcons, type IconSource } from '@parasolui/ui/icon-value'
import { sendPageCommand } from './page-command'
import { MemorySource } from '../sources/memory.svelte'
import { rowIconUpload } from '../core'

afterEach(cleanup)
beforeEach(() => {
	clearRecentIcons()
	localStorage.removeItem('parasol:icon-picker:source')
})

const shapes: IconSource = {
	id: 'shapes',
	name: 'Shapes',
	icon: 'lucide:box',
	local: true,
	search: () => ({ groups: [{ id: 'all', items: [{ value: { type: 'icon', name: 'lucide:star' }, label: 'Star' }] }] }),
}
const now = () => screen.getByTestId('icon-now').textContent

describe('the page icon', () => {
	it('Add icon opens the picker while the page has none; a pick sets it', async () => {
		render(Fixture, { sources: [shapes] })
		expect(screen.queryByTestId('page-icon')).toBeNull()
		await fireEvent.click(screen.getByTestId('page-add-icon'))
		const field = await screen.findByRole('combobox', { hidden: true })
		await waitFor(() => expect(screen.queryAllByRole('option', { hidden: true })).toHaveLength(1))
		await fireEvent.keyDown(field, { key: 'Enter' })
		expect(now()).toBe(JSON.stringify({ type: 'icon', name: 'lucide:star' }))
		await waitFor(() => expect(screen.queryByTestId('page-add-icon')).toBeNull())
		expect(screen.getByTestId('page-icon')).toBeInTheDocument()
	})

	it('a click on the icon opens the picker, and Remove brings Add icon back', async () => {
		render(Fixture, { icon: '🚀', sources: [shapes] })
		expect(screen.queryByTestId('page-add-icon')).toBeNull()
		await fireEvent.click(screen.getByRole('button', { name: 'Change icon' }))
		await fireEvent.click(await screen.findByRole('button', { name: 'Remove', hidden: true }))
		expect(now()).toBe('none')
		await waitFor(() => expect(screen.getByTestId('page-add-icon')).toBeInTheDocument())
	})

	it('without onicon the icon is drawn alone, and there is no Add icon', () => {
		render(Fixture, { icon: '🚀', editable: false })
		expect(screen.getByTestId('page-icon')).toHaveTextContent('🚀')
		expect(screen.queryByRole('button', { name: 'Change icon' })).toBeNull()
		cleanup()
		render(Fixture, { icon: null, editable: false })
		expect(screen.queryByTestId('page-add-icon')).toBeNull()
	})
})

// An app's menus open the page's own pickers (Add icon, Change cover, Reposition: page-command.ts).
describe('page commands', () => {
	it('icon opens the icon picker; a page that can’t change it says no', async () => {
		render(Fixture, { sources: [shapes], page: 'r1' })
		expect(sendPageCommand('icon', 'r1')).toBe(true)
		expect(await screen.findByRole('combobox', { hidden: true })).toBeInTheDocument()
		cleanup()
		render(Fixture, { editable: false, page: 'r2' })
		expect(sendPageCommand('icon', 'r2')).toBe(false)
		expect(sendPageCommand('cover', 'r2')).toBe(false)
	})

	it('reposition needs a cover; cover opens its picker', async () => {
		render(Fixture, { page: 'r1' })
		expect(sendPageCommand('reposition', 'r1')).toBe(false)
		expect(sendPageCommand('cover', 'r1')).toBe(true)
		cleanup()
		render(Fixture, { page: 'r1', cover: 'https://example.com/a.jpg' })
		expect(sendPageCommand('reposition', 'r1')).toBe(true)
		await waitFor(() => expect(document.querySelector('[data-testid="page-hero"]')?.textContent ?? '').toMatch(/Save|Cancel|100%|Zoom/i))
	})

	it('title puts the caret at the end of the page’s title (a page just made, named first)', () => {
		render(Fixture, { page: 'r1' })
		expect(sendPageCommand('title', 'r1')).toBe(true)
		const title = screen.getByTestId('page-title') as HTMLTextAreaElement
		expect(document.activeElement).toBe(title)
		expect(title.selectionStart).toBe(title.value.length)
	})

	it('with no page on screen nothing takes it', () => {
		expect(sendPageCommand('icon')).toBe(false)
	})
})

describe('rowIconUpload', () => {
	const fields = [
		{ id: 'name', name: 'Name', type: 'text' as const, primary: true },
		{ id: 'icon', name: 'Icon', type: 'text' as const, pageIcon: true },
	]
	it('stores the file through the source, then sets the icon to its address', async () => {
		const s: MemorySource & { uploadFile?: (f: Blob, name?: string) => Promise<string> } = new MemorySource(structuredClone(fields), [{ id: 'a', values: { name: 'A', icon: null } }])
		expect(rowIconUpload(s, 'a')).toBeUndefined()
		const kept: string[] = []
		s.uploadFile = async (_f: Blob, name?: string) => (kept.push(name ?? ''), `/files/${name}`)
		const up = rowIconUpload(s, 'a')!
		await up(new File(['x'], 'logo.png', { type: 'image/png' }))
		expect(kept).toEqual(['logo.png'])
		expect(s.cell('a', 'icon').value).toEqual({ type: 'picture', src: '/files/logo.png', title: 'logo.png' })
	})
})
