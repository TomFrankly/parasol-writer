import { afterEach, describe, expect, it } from 'vitest'
import type { Field } from './model'
import { openRef, parseRef, refInfo, setRefResolver } from './refs'
import { NO_GROUP, TYPES } from './types'

const THINGS: Record<string, { name: string; kind: string }> = {
	'system:sound': { name: 'Sound', kind: 'system' },
	'thing:abc/sub': { name: 'Sub thing', kind: 'thing' },
}
const opened: string[] = []
const one: Field = { id: 'r', name: 'Ref', type: 'ref' }
const many: Field = { id: 'rs', name: 'Refs', type: 'ref', many: true }

function withResolver() {
	setRefResolver({
		resolve: (id) => THINGS[id] ?? null,
		open: (id) => void opened.push(id),
		search: (q, kinds) => Object.entries(THINGS).filter(([, t]) => t.name.toLowerCase().includes(q.toLowerCase()) && (!kinds || kinds.includes(t.kind))).map(([id, t]) => ({ id, ...t })),
	})
}
afterEach(() => {
	setRefResolver(null)
	opened.length = 0
})

describe('ref fields', () => {
	it('show the id, not marked gone, when the app has no resolver', () => {
		expect(refInfo('system:sound')).toEqual({ name: 'system:sound', kind: 'system', gone: undefined })
		expect(TYPES.ref.format('system:sound', one)).toBe('system:sound')
	})

	it('name refs through the resolver and mark missing ones gone', () => {
		withResolver()
		expect(TYPES.ref.format(['system:sound', 'thing:abc/sub'], many)).toBe('Sound, Sub thing')
		expect(refInfo('system:gone').gone).toBe(true)
		expect(TYPES.ref.ops.find((o) => o.id === 'gone')!.test(['system:sound', 'system:gone'], null, many)).toBe(true)
	})

	it('parse ids as they are and names through search', () => {
		expect(parseRef('system:sound')).toBe('system:sound')
		expect(parseRef('Sound')).toBeUndefined()
		withResolver()
		expect(parseRef('sound')).toBe('system:sound')
		expect(TYPES.ref.parse('Sound, thing:abc/sub', many).value).toEqual(['system:sound', 'thing:abc/sub'])
		expect(TYPES.ref.parse('Nothing like it', one).value).toBeUndefined()
		expect(TYPES.ref.parse('', many).value).toEqual([])
	})

	it('find names only among a field’s kinds', () => {
		withResolver()
		const things: Field = { ...one, refKinds: ['thing'] }
		expect(parseRef('s', ['system'])).toBe('system:sound')
		expect(parseRef('s', ['thing'])).toBe('thing:abc/sub')
		expect(TYPES.ref.parse('Sound', things).value).toBeUndefined()
		expect(TYPES.ref.parse('Sub', things).value).toBe('thing:abc/sub')
	})

	it('group by what they point at and move between groups', () => {
		withResolver()
		expect(TYPES.ref.groups(['system:sound'], many)).toEqual([{ key: 'system:sound', label: 'Sound' }])
		expect(TYPES.ref.intoGroup!(['system:sound'], 'system:sound', 'thing:abc/sub', many)).toEqual(['thing:abc/sub'])
		expect(TYPES.ref.intoGroup!('system:sound', 'system:sound', NO_GROUP, one)).toBeNull()
	})

	it('open through the resolver, never a gone one', () => {
		withResolver()
		expect(openRef('system:sound')).toBe(true)
		expect(openRef('system:gone')).toBe(false)
		expect(opened).toEqual(['system:sound'])
	})
})

describe('the core', () => {
	it('imports nothing but itself: no Svelte, no layouts', () => {
		const files = import.meta.glob<string>(['./*.ts', '!./*.test.ts'], { query: '?raw', import: 'default', eager: true })
		expect(Object.keys(files).length).toBeGreaterThan(5)
		for (const [file, code] of Object.entries(files)) {
			// The one import from outside: the hue names from the tokens (Choice.hue's type, and hueOf's list),
			// a generated file of plain data that imports nothing (checked below).
			const imports = [...code.matchAll(/from '([^']+)'/g)].map((m) => m[1]).filter((i) => i !== '@parasolui/tokens/hues')
			expect(imports.filter((i) => !i.startsWith('./')), file).toEqual([])
		}
	})
	it('the hue names it takes from the tokens import nothing themselves', () => {
		const hues = import.meta.glob<string>('../../../tokens/generated/hues.ts', { query: '?raw', import: 'default', eager: true })
		const code = Object.values(hues)[0]
		expect(code).toContain('export const HUES')
		expect(code).not.toMatch(/^import /m)
	})
})
