// ImageSlot: a picture property takes a pasted, dropped or picked picture, and Remove clears it.
// Its picture opens large on a double-click or ↵ on the slot, never on a click (rule 96).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import ImageSlot from './ImageSlot.svelte'

const opened = vi.hoisted(() => [] as HTMLImageElement[])
vi.mock('@parasolui/ui/lightbox', async (real) => {
	const kit = await real<typeof import('@parasolui/ui/lightbox')>()
	return { ...kit, openLightbox: (img: HTMLImageElement) => opened.push(img) }
})

afterEach(() => {
	cleanup()
	opened.length = 0
})

/** A PNG's signature and IEND: enough for @parasolui/uploads to read it as a PNG. */
const png = () => new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130])], 'cover.png', { type: 'image/png' })
/** jsdom has no DataTransfer: an object with the files is all the slot reads. */
const transfer = (files: File[]) => ({ files, items: files.map((f) => ({ kind: 'file', type: f.type })) })

describe('ImageSlot', () => {
	it('takes a pasted picture', async () => {
		const onput = vi.fn()
		render(ImageSlot, { value: null, label: 'Cover', onput, testid: 'slot' })
		await fireEvent.paste(screen.getByTestId('slot'), { clipboardData: transfer([png()]) })
		await vi.waitFor(() => expect(onput).toHaveBeenCalledOnce())
		expect((onput.mock.calls[0][0] as File).name).toBe('cover.png')
	})
	it('ignores a paste with no picture in it', async () => {
		const onput = vi.fn()
		render(ImageSlot, { value: null, label: 'Cover', onput, testid: 'slot' })
		await fireEvent.paste(screen.getByTestId('slot'), { clipboardData: transfer([new File(['hi'], 'a.txt', { type: 'text/plain' })]) })
		await new Promise((r) => setTimeout(r, 20))
		expect(onput).not.toHaveBeenCalled()
	})
	it('takes a dropped picture', async () => {
		const onput = vi.fn()
		render(ImageSlot, { value: null, label: 'Cover', onput, testid: 'slot' })
		await fireEvent.drop(screen.getByTestId('slot'), { dataTransfer: transfer([png()]) })
		await vi.waitFor(() => expect(onput).toHaveBeenCalledOnce())
	})
	it('hands over what a photo says about itself only when `metadata` keeps it', async () => {
		const sig = [137, 80, 78, 71, 13, 10, 26, 10]
		const text = [0, 0, 0, 3, 116, 69, 88, 116, 97, 0, 98, 0, 0, 0, 0] // tEXt: "a" is "b"
		const end = [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]
		const file = () => new File([new Uint8Array([...sig, ...text, ...end])], 'a.png', { type: 'image/png' })
		const onput = vi.fn()
		for (const metadata of ['all', 'keep'] as const) {
			render(ImageSlot, { value: null, label: 'Cover', onput, metadata, testid: 'slot' })
			await fireEvent.drop(screen.getByTestId('slot'), { dataTransfer: transfer([file()]) })
			await vi.waitFor(() => expect(onput).toHaveBeenCalled())
			expect((onput.mock.lastCall![0] as File).size).toBe(sig.length + end.length + (metadata === 'keep' ? text.length : 0))
			onput.mockClear()
			cleanup()
		}
	})
	it('removes the picture with Remove', async () => {
		const onput = vi.fn()
		render(ImageSlot, { value: 'data:image/png;base64,AAAA', label: 'Cover', onput, testid: 'slot' })
		await fireEvent.click(screen.getByTestId('slot-bar-remove'))
		expect(onput).toHaveBeenCalledWith(null)
	})
	it('keeps its actions in the kit ActionBar on the picture, and a pick button while empty', () => {
		const { unmount } = render(ImageSlot, { value: 'data:image/png;base64,AAAA', label: 'Cover', onput: vi.fn(), testid: 'slot' })
		const names = [...screen.getByRole('toolbar', { name: 'Cover' }).querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))
		expect(names).toEqual(['Open large', 'Replace the picture', 'Remove the picture'])
		unmount()
		render(ImageSlot, { value: null, label: 'Cover', onput: vi.fn(), testid: 'slot' })
		expect(screen.queryByRole('toolbar')).toBeNull()
		expect(screen.getByTestId('slot-pick')).toBeTruthy()
	})
	it('opens its picture on a double-click or ↵ on the slot, never on a click', async () => {
		render(ImageSlot, { value: 'data:image/png;base64,AAAA', label: 'Cover', onput: vi.fn(), testid: 'slot' })
		const slot = screen.getByTestId('slot')
		const img = slot.querySelector('img')!
		await fireEvent.click(img)
		expect(opened).toHaveLength(0)
		await fireEvent.keyDown(slot, { key: 'Enter' })
		expect(opened).toEqual([img])
	})
})
