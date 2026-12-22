import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NoteSettings, type Screen } from './note-settings'

const PAPER = '{"paper":true}'
beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-22T12:00:00Z') }))
afterEach(() => void vi.useRealTimers())

/** One browser: what it keeps, what Writer shows, and what it sent. */
function browser(kept = new Map<string, string>(), shown = new Map<string, string>()) {
	const sent: string[] = []
	const screen: Screen = { read: () => (key) => shown.get(key) ?? '', set: (key, json) => void (json ? shown.set(key, json) : shown.delete(key)), tidy: (json) => (json.startsWith('{') ? json : '') }
	const settings = new NoteSettings({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) }, screen, async (page, json) => void sent.push(`${page} ${json}`))
	return { settings, kept, shown, sent, again: async () => (await vi.advanceTimersByTimeAsync(0), browser(kept, shown)) }
}
const say = (b: ReturnType<typeof browser>, value: string | undefined, key = 'a/1') => (b.settings.at('1', key), b.settings.take('1', value))

it('keeps Paper Mode through a reload, though Notion answers with what the note said before', async () => {
	const b = browser()
	say(b, '')
	b.shown.set('a/1', PAPER)
	await b.settings.send()
	expect(b.sent).toEqual([`1 ${PAPER}`])
	const next = await b.again()
	say(next, '')
	expect(next.shown.get('a/1')).toBe(PAPER)
	say(next, PAPER)
	await next.settings.send()
	expect(next.sent).toEqual([])
})

it('shows what another device set, and what it turned off', async () => {
	const b = browser()
	say(b, PAPER)
	expect(b.shown.get('a/1')).toBe(PAPER)
	const next = await b.again()
	say(next, '')
	expect(next.shown.has('a/1')).toBe(false)
	await next.settings.send()
	expect(next.sent).toEqual([])
})

it('takes the settings along to another folder', async () => {
	const b = browser()
	say(b, PAPER)
	say(b, PAPER, 'b/1')
	expect([...b.shown]).toEqual([['b/1', PAPER]])
	await b.settings.send()
	expect(b.sent).toEqual([])
})

it('sends what this browser had before the property was there, and nothing without the property', async () => {
	const b = browser(new Map(), new Map([['a/1', PAPER]]))
	say(b, undefined)
	await b.settings.send()
	expect(b.sent).toEqual([])
	say(b, '')
	await b.settings.send()
	expect(b.sent).toEqual([`1 ${PAPER}`])
})

it('tries again after a save that failed', async () => {
	const shown = new Map([['a/1', PAPER]])
	const [sent, said]: string[][] = [[], []]
	let down = true
	const s = new NoteSettings({ getItem: () => null, setItem: () => {} }, { read: () => (k) => shown.get(k) ?? '', set: () => {}, tidy: (j) => j }, async (_p, json) => {
		if (down) throw new Error('Offline')
		sent.push(json)
	}, (m) => said.push(m))
	s.at('1', 'a/1')
	s.take('1', '')
	await s.send()
	await s.send()
	down = false
	await s.send()
	expect([sent, said.length]).toEqual([[PAPER], 1])
})
