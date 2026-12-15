import { describe, expect, it } from 'vitest'
import { freeName, safeName } from './names'

describe('safeName', () => {
	it('drops characters Windows forbids', () => expect(safeName('a/b:c?*"<>|')).toBe('a b c'))
	it('trims trailing dots and spaces', () => expect(safeName('Plans... ')).toBe('Plans'))
	it('drops leading dots, so a note never hides itself', () => expect(safeName('.secret')).toBe('secret'))
	it('falls back for an empty name', () => expect(safeName('  ')).toBe('Untitled'))
	it('avoids reserved device names', () => expect(safeName('CON')).toBe('CON note'))
	it('keeps Unicode', () => expect(safeName('Café ☕')).toBe('Café ☕'))
})

describe('freeName', () => {
	const taken = (names: string[]) => (n: string) => names.map((x) => x.toLowerCase()).includes(n)
	it('keeps a free name', () => expect(freeName('Trip', '.md', taken([]))).toBe('Trip.md'))
	it('numbers a taken one', () => expect(freeName('Trip', '.md', taken(['trip.md']))).toBe('Trip 2.md'))
	it('counts on from a number', () => expect(freeName('Trip 2', '.md', taken(['Trip 2.md', 'Trip 3.md']))).toBe('Trip 4.md'))
	it('is case-insensitive, as macOS and Windows are', () => expect(freeName('trip', '.md', taken(['Trip.md']))).toBe('trip 2.md'))
})
