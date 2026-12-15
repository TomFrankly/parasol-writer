import { describe, expect, it } from 'vitest'
import { caseLike, wordsIn } from './words'

const words = (t: string) => wordsIn(t).map((w) => w.word)

describe('wordsIn', () => {
	it('splits on spaces, punctuation and hyphens, keeping apostrophes inside', () => {
		expect(words('Don’t stop—a well-known “word”.')).toEqual(["Don't", 'stop', 'well', 'known', 'word'])
	})
	it('skips web and email addresses, and words with digits', () => {
		expect(words('See https://exmple.com/teh or me@exmple.org, www.exmple.net and mp3 files')).toEqual(['See', 'or', 'and', 'files'])
	})
	it('gives each word’s place in the text', () => {
		expect(wordsIn('a teh cat')).toEqual([
			{ word: 'teh', from: 2, to: 5 },
			{ word: 'cat', from: 6, to: 9 },
		])
	})
})

describe('caseLike', () => {
	it('follows the word’s casing', () => {
		expect(caseLike('the', 'Teh')).toBe('The')
		expect(caseLike('the', 'TEH')).toBe('THE')
		expect(caseLike('the', 'teh')).toBe('the')
	})
})
