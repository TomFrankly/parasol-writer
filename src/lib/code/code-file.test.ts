import { describe, expect, it } from 'vitest'
import { MAX_EDIT_BYTES, decodeCode, encodeCode, isCodeFile, parseExtensions, type CodeText } from './code-file'

const bytes = (s: string) => new TextEncoder().encode(s)
const roundTrip = (s: string) => {
	const d = decodeCode(bytes(s)) as CodeText
	return encodeCode(d.text, d)
}

describe('code files', () => {
	it('opens code by its extension, and the ones a reader adds', () => {
		expect(isCodeFile('app.ts')).toBe(true)
		expect(isCodeFile('Dockerfile')).toBe(true)
		expect(isCodeFile('.env')).toBe(true)
		expect(isCodeFile('photo.png')).toBe(false)
		expect(isCodeFile('notes.astro')).toBe(false)
		expect(isCodeFile('notes.astro', ['astro'])).toBe(true)
	})

	it('reads typed extensions with or without dots', () => {
		expect(parseExtensions('toml, .gql  *.astro;GQL bad/one')).toEqual(['toml', 'gql', 'astro'])
	})

	it('keeps CRLF, LF, a byte-order mark and the last line as the file had them', () => {
		for (const s of ['a\r\nb\r\n', 'a\nb\n', 'a\nb', '﻿x\r\ny', '', '\n'] as const) expect(roundTrip(s)).toBe(s)
		const d = decodeCode(bytes('a\r\nb\r\n')) as CodeText
		expect(d.text).toBe('a\nb\n')
		expect(encodeCode('a\nb\nc\n', d)).toBe('a\r\nb\r\nc\r\n')
	})

	it('turns away binary files and text that isn’t UTF-8', () => {
		expect(decodeCode(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x01]))).toEqual({ refused: 'It isn’t a text file.' })
		expect(decodeCode(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toEqual({ refused: 'It isn’t UTF-8 text.' })
	})

	it('opens a file over 1 MB read-only', () => {
		expect((decodeCode(bytes('x'.repeat(MAX_EDIT_BYTES + 1))) as CodeText).readOnly).toBe(true)
		expect((decodeCode(bytes('x'.repeat(10))) as CodeText).readOnly).toBe(false)
	})
})
