// In development the console says when a source ignores a property setting a view sent it, and a
// source can say it doesn't keep the cover's height, so its page doesn't offer it.
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/svelte'
import { flushSync } from 'svelte'
import ViewHost from './ViewHost.svelte'
import { ViewModel } from './view-model.svelte'
import { MemorySource } from './sources/memory.svelte'
import { SOURCE_HAS } from './dropped-settings'
import { makeView, type DataSource, type Field } from './core'
import { loadAll } from './load-all'

const FIELDS: Field[] = [
	{ id: 'name', name: 'Name', type: 'text', primary: true },
	{ id: 'cover', name: 'Cover', type: 'image', pageCover: true, coverHeight: { size: 240 } },
	{ id: 'n', name: 'N', type: 'number' },
]
type Patch = Partial<Omit<Field, 'id'>>

/** A source whose updateField is `take`, which may pass the patch on to MemorySource's own. */
class Own extends MemorySource {
	constructor(public take: (id: string, patch: Patch, pass: (patch: Patch) => void) => unknown) {
		super(structuredClone(FIELDS), [{ id: 'a', values: { name: 'A', cover: 'https://example.com/a.png' } }])
	}
	updateField(id: string, patch: Patch) {
		return this.take(id, patch, (p) => super.updateField(id, p)) as void
	}
}
const viewed = (s: DataSource) => new ViewModel(s, makeView(s.fields)).source
let warn: ReturnType<typeof vi.spyOn>
const waitOut = () => vi.advanceTimersByTimeAsync(SOURCE_HAS * 3)

beforeAll(loadAll)
beforeEach(() => {
	vi.useFakeTimers()
	warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
	cleanup()
	vi.unstubAllEnvs()
	vi.useRealTimers()
	warn.mockRestore()
})

describe('a setting the source ignores', () => {
	it('is said once, with what was lost, where it came from and both ways out', async () => {
		const s = new Own(() => {})
		viewed(s).updateField!('cover', { coverHeight: { size: 100 } })
		viewed(s).updateField!('cover', { coverHeight: { size: 120 } })
		await waitOut()
		viewed(s).updateField!('cover', { coverHeight: { size: 130 } })
		await waitOut()
		expect(warn.mock.calls).toEqual([
			[
				`[@parasolui/views] The source ignored a change to the property "cover": its coverHeight is still what it was, so the change is lost. It came from the page cover (Cover height for all pages, Lock aspect ratio, Collapse cover, or dragging its bottom edge). Either keep it in the source's updateField (a class that extends MemorySource passes on what it doesn't handle: super.updateField(id, patch)), or set the source's can.coverHeight = false so views don't offer it.`,
			],
		])
	})

	it('names only the settings dropped from a change partly kept', async () => {
		const s = new Own((_, { decimals }, pass) => pass({ decimals }))
		viewed(s).updateField!('n', { decimals: 2, unit: 'kg' })
		await waitOut()
		expect(warn).toHaveBeenCalledOnce()
		expect(warn.mock.calls[0][0]).toMatch(/"n": its unit .*Edit property › Unit.*can\.editFields = false/)
	})

	it.each<[string, Own['take']]>([
		['kept at once', (_, p, pass) => pass(p)],
		['kept once it’s stored', (_, p, pass) => void setTimeout(() => pass(p), SOURCE_HAS - 100)],
		['kept after a slow save it returns', (_, p, pass) => new Promise<void>((done) => setTimeout(() => (pass(p), done()), SOURCE_HAS * 2))],
		['kept as the source’s own version', (_, _p, pass) => pass({ coverHeight: { size: 101 } })],
		[
			'shown, then taken back when its save fails',
			(_, p, pass) => {
				setTimeout(() => pass(p), 50)
				setTimeout(() => pass({ coverHeight: { size: 240 } }), 100)
			},
		],
	])('says nothing for one %s', async (_, take) => {
		viewed(new Own(take)).updateField!('cover', { coverHeight: { size: 100 } })
		await waitOut()
		expect(warn).not.toHaveBeenCalled()
	})

	it('says nothing for a value that was there already, or one put back before the source stored it', async () => {
		const s = new Own(() => {})
		const v = viewed(s)
		v.updateField!('cover', { coverHeight: { size: 240 }, description: '' })
		v.updateField!('n', { unit: 'kg' })
		v.updateField!('n', { unit: undefined })
		await waitOut()
		expect(warn).not.toHaveBeenCalled()
	})

	it('is not watched for in production', async () => {
		vi.stubEnv('DEV', false)
		const s = new Own(() => {})
		expect(viewed(s)).toBe(s)
		viewed(s).updateField!('cover', { coverHeight: { size: 100 } })
		await waitOut()
		expect(warn).not.toHaveBeenCalled()
	})
})

describe('can.coverHeight: false', () => {
	const page = (s: MemorySource) => {
		const view = $state(makeView(s.fields, { kind: 'list' }))
		render(ViewHost, { props: { source: s, view, opened: 'a' } })
		flushSync()
		return screen.getByTestId('page-hero')
	}

	it('leaves the height controls out of the page, and still shows the height the app gave', () => {
		const s = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'A', cover: 'https://example.com/a.png' } }])
		s.can.coverHeight = false
		const hero = page(s)
		expect(screen.queryByTestId('page-hero-resize')).toBeNull()
		expect(hero.getAttribute('data-height')).toBe('custom')
	})

	it('is on when missing, even for a source whose properties are fixed', () => {
		const s = new MemorySource(structuredClone(FIELDS), [{ id: 'a', values: { name: 'A', cover: 'https://example.com/a.png' } }])
		s.can.editFields = false
		page(s)
		expect(screen.getByTestId('page-hero-resize')).toBeInTheDocument()
	})
})
