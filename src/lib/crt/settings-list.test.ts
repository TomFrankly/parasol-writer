import { expect, test } from 'vitest'
import { applyPreset, CRT_DEFAULTS, crtMode, crtSettings, toggleKeySounds } from './crt-settings.svelte'
import { AMOUNTS, PRESETS } from './phosphoric/tube/knobs'
import { crtSections } from './settings-list'

const all = () => crtSections(crtSettings.current).flatMap((s) => s.settings)
const find = (id: string) => all().find((s) => s.id === id)!

test('every setting has one row, with a name of its own', () => {
	Object.assign(crtSettings.current, CRT_DEFAULTS, { board: 'blue', ambiance: true })
	const ids = all().map((s) => s.id)
	expect(new Set(ids).size).toBe(ids.length)
	for (const name of [...AMOUNTS, 'rows', 'ambiance', 'controls', 'keys', 'phosphor', 'font', 'font-size']) expect(ids).toContain(name)
	Object.assign(crtSettings.current, CRT_DEFAULTS)
	expect(all().map((s) => s.id)).not.toContain('volume')
})

test('a preset shows by name until something in it changes', () => {
	for (const name of Object.keys(PRESETS)) {
		applyPreset(name)
		expect(find('preset')).toMatchObject({ value: name, shown: name })
	}
	const glow = find('glow')
	if (glow.kind === 'amount') glow.set(0.99)
	expect(find('preset')).toMatchObject({ shown: 'Custom' })
})

test('key sounds come back with the keyboard they had', () => {
	crtSettings.current.board = 'brown'
	toggleKeySounds()
	expect(crtSettings.current.board).toBe('off')
	toggleKeySounds()
	expect(crtSettings.current.board).toBe('brown')
})

test('the mode follows a file that moves', () => {
	crtMode.set('a/One.md', true)
	crtMode.set('b/Two.md', true)
	crtMode.moved((id) => (id.startsWith('a/') ? id.replace('a/', 'c/') : id))
	expect(['a/One.md', 'c/One.md', 'b/Two.md'].map((id) => crtMode.on(id))).toEqual([false, true, true])
})
