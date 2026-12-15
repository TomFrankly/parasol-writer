// announce (announce.ts): two live regions per root, text set after a tick, repeats announce.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANNOUNCE_CLEAR_MS, ANNOUNCE_DELAY_MS, announce, clearAnnouncements } from './announce'

const region = (kind: string, root: ParentNode = document) =>
	root.querySelector<HTMLElement>(`[data-parasol-announcer="${kind}"]`)

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
	clearAnnouncements()
	document.body.innerHTML = ''
	vi.useRealTimers()
})

describe('announce', () => {
	it('mounts one polite and one assertive region, once', () => {
		announce('a')
		announce('b')
		announce('c', { assertive: true })
		expect(document.querySelectorAll('[data-parasol-announcer]')).toHaveLength(2)
		expect(region('polite')!.getAttribute('aria-live')).toBe('polite')
		expect(region('assertive')!.getAttribute('aria-live')).toBe('assertive')
		expect(region('polite')!.style.position).toBe('absolute')
	})

	it('sets the text after a tick, not at once', () => {
		announce('3 results')
		expect(region('polite')!.textContent).toBe('')
		vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
		expect(region('polite')!.textContent).toBe('3 results')
	})

	it('announces the same message again', () => {
		announce('Saved')
		vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
		announce('Saved')
		expect(region('polite')!.textContent).toBe('')
		vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
		expect(region('polite')!.textContent).toBe('Saved')
	})

	it('keeps only the latest of a burst', () => {
		announce('one')
		announce('two')
		vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
		expect(region('polite')!.textContent).toBe('two')
	})

	it('sends errors to the assertive region only', () => {
		announce('Failed', { assertive: true })
		vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
		expect(region('assertive')!.textContent).toBe('Failed')
		expect(region('polite')?.textContent ?? '').toBe('')
	})

	it('clears stale text', () => {
		announce('Saved')
		vi.advanceTimersByTime(ANNOUNCE_DELAY_MS + ANNOUNCE_CLEAR_MS)
		expect(region('polite')!.textContent).toBe('')
	})

	it('re-creates a region that was removed from the document', () => {
		announce('a')
		document.body.innerHTML = ''
		announce('b')
		vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
		expect(region('polite')!.textContent).toBe('b')
	})

	it('mounts into a shadow root when asked', () => {
		const host = document.body.appendChild(document.createElement('div'))
		const root = host.attachShadow({ mode: 'open' })
		announce('inside', { root })
		vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
		expect(region('polite', root)!.textContent).toBe('inside')
		expect(region('polite')).toBeNull()
	})

	it('ignores empty text', () => {
		announce('')
		expect(document.querySelector('[data-parasol-announcer]')).toBeNull()
	})
})
