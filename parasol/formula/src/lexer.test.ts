import './index'
import { describe, expect, it } from 'vitest'
import { lexFormula } from './lexer'

function tokens(source: string) {
	return lexFormula(source).tokens.filter((token) => token.type !== 'ws' && token.type !== 'eof')
}

describe('formula lexer', () => {
	it('tokenizes numbers, strings, idents, and operators with offsets', () => {
		const lexed = tokens('1 + "a"')
		expect(lexed.map((token) => token.type)).toEqual(['number', 'op', 'string'])
		expect(lexed[0]).toMatchObject({ value: 1, from: 0, to: 1 })
		expect(lexed[2]).toMatchObject({ type: 'string', value: 'a', from: 4, to: 7 })
	})

	it('reads a reference token as one token', () => {
		const lexed = tokens('{{ref:title}}.upper()')
		expect(lexed[0]).toMatchObject({
			type: 'ref',
			key: 'title',
			from: 0,
			to: '{{ref:title}}'.length,
		})
		expect(lexed[1]).toMatchObject({ type: 'op', value: '.' })
	})

	it('decodes known escapes and keeps unknown ones', () => {
		const decoded = tokens('"\\u0041\\n\\t\\"\\\\"')[0]
		expect(decoded).toMatchObject({ type: 'string', value: 'A\n\t"\\' })
		const kept = tokens('"\\d \\b"')[0]
		expect(kept).toMatchObject({ type: 'string', value: '\\d \\b' })
	})

	it('reports an unclosed string and still tokenizes what came before it', () => {
		const { tokens: all, errors } = lexFormula('1 + "hi')
		expect(errors[0]?.message).toMatch(/closing quote/)
		expect(all.some((token) => token.type === 'number')).toBe(true)
		expect(all.some((token) => token.type === 'string')).toBe(true)
	})

	it('reports a character the language does not use', () => {
		const { errors } = lexFormula('1 ^ 2')
		expect(errors[0]).toMatchObject({ kind: 'syntax', from: 2, to: 3 })
	})

	it('reads a block comment and leaves the same characters inside a string', () => {
		const lexed = tokens('/* note */ "Ada"')
		expect(lexed.map((token) => token.type)).toEqual(['comment', 'string'])
		expect(lexed[1]).toMatchObject({ value: 'Ada' })
		expect(tokens('"/* x */"')[0]).toMatchObject({ type: 'string', value: '/* x */' })
		expect(tokens('1/2').map((token) => token.type)).toEqual(['number', 'op', 'number'])
		const open = lexFormula('1 /*')
		expect(open.errors[0]?.message).toMatch(/\*\//)
		expect(open.tokens.some((token) => token.type === 'comment')).toBe(true)
	})
})
