import { beforeEach, expect, test, vi } from 'vitest'

type Sent = { tabs: { rows: Record<string, unknown>[] }[]; tab: string }
const heard: Record<string, (what: unknown) => void> = {}
let shown: Sent | null = null
let putAway: (picked: object) => void = () => {}
vi.mock('@capacitor/core', () => ({
	registerPlugin: (): object => ({
		addListener: async (event: string, on: (what: unknown) => void): Promise<void> => void (heard[event] = on),
		updateMenu: async () => {},
		menu: (card: Sent): Promise<object> => ((shown = card), new Promise<object>((done) => (putAway = done))),
	}),
}))
vi.mock('../native', () => ({ isNativeApp: () => true, cardColors: () => ({}) }))
const { tabsOnCard } = await import('./native-cards')

beforeEach(() => void (shown = null))

test('a card with tabs: rows go over without their functions, and each press finds its own', async () => {
	const said: string[] = []
	const tabs = () => [
		{ id: 'headings', label: 'Headings', icon: 'list', empty: 'None', rows: [{ id: 'h', label: 'One', level: 1, run: () => said.push('jump'), more: { label: 'Zoom', icon: 'zoom-in', run: () => said.push('zoom') } }] },
		{ id: 'info', label: 'Info', icon: 'info', empty: 'None', rows: [{ id: 'words', label: 'Words', value: '3' }, { id: 'tags', label: 'Tags', items: [{ id: 'new', label: 'New Tag…', ask: { title: 'New Tag', button: 'Add', run: (t: string) => said.push(`add ${t}`) } }] }, { id: 'snap', label: 'Snapshot', run: () => {}, remove: { label: 'Delete', run: () => said.push('delete') } }] },
	]
	const done = tabsOnCard('Note', tabs, { open: 'info', pick: (id) => said.push(`tab ${id}`) }, () => {})
	await vi.waitFor(() => expect(shown).not.toBeNull())
	expect(shown!.tab).toBe('info')
	expect(JSON.parse(JSON.stringify(shown!.tabs))).toEqual(shown!.tabs)
	expect(shown!.tabs[1]!.rows[0]).toMatchObject({ id: 'words', fact: true })
	expect(shown!.tabs[0]!.rows[0]).not.toHaveProperty('fact')
	heard.press!({ id: 'headings', act: 'tab' })
	heard.press!({ id: 'new', text: 'blue' })
	heard.press!({ id: 'snap', act: 'remove' })
	putAway({ id: 'h', act: 'more' })
	await done
	expect(said).toEqual(['tab headings', 'add blue', 'delete', 'zoom'])
	// Put away: a late press does nothing.
	heard.press!({ id: 'new', text: 'late' })
	expect(said).toHaveLength(4)
})
