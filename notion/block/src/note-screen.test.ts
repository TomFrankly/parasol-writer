import { beforeAll, expect, it, vi } from 'vitest'
import type { Screen } from './note-settings'

let screen: Screen
beforeAll(async () => {
	const kept = new Map<string, string>()
	vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string): void => void kept.set(k, v), removeItem: (k: string): void => void kept.delete(k) })
	screen = (await import('./note-screen')).noteSettings
})

it('keeps CRT Mode with the note, and only on it', () => {
	screen.set('a/1', '{"hemingway":true,"crt":true}')
	expect(screen.read()('a/1')).toContain('"crt":true')
	expect(screen.read()('a/2')).toBe('')
	screen.set('a/1', '')
	expect(screen.read()('a/1')).toBe('')
})

it('reads only a yes for CRT Mode', () => {
	expect(screen.tidy('{"crt":true}')).toBe('{"crt":true}')
	expect(screen.tidy('{"crt":false}')).toBe('')
	expect(screen.tidy('{"crt":"on"}')).toBe('')
})
