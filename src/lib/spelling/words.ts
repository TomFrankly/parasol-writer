/**
 * Words in text, as the spell checker reads them: letters with apostrophes inside ("don't"), so a
 * hyphenated compound is checked a part at a time ("well-known" is "well" and "known"). Web
 * addresses and email addresses are skipped, as are words with digits ("mp3").
 */

export type WordAt = { word: string; from: number; to: number }

const WORD = /[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ'’]*/g
/** A web address, a bare domain with a path, or an email address. */
const ADDRESS = /\b(?:[a-z][a-z0-9+.-]*:\/\/\S+|www\.\S+|[\w.+-]+@[\w-]+\.[\w.-]+|[\w-]+\.(?:com|org|net|io|dev|app|co|edu|gov)(?:\/\S*)?)/gi

/** A word as the dictionary looks it up: curly apostrophes made straight, no apostrophe at either end. */
export function normalize(raw: string): string {
	return raw.replace(/[‘’]/g, "'").replace(/^'+|'+$/g, '')
}

/** The words in a run of text, with where each starts and ends. */
export function wordsIn(text: string): WordAt[] {
	const skip: [number, number][] = []
	for (const m of text.matchAll(ADDRESS)) skip.push([m.index, m.index + m[0].length])
	const out: WordAt[] = []
	for (const m of text.matchAll(WORD)) {
		const from = m.index
		const to = from + m[0].length
		if (skip.some(([a, b]) => from < b && to > a)) continue
		// Part of a longer run with digits or underscores ("mp3", "snake_case"): not a word.
		if (/[\w]/.test(text[to] ?? '') || /[\w]/.test(text[from - 1] ?? '')) continue
		const word = normalize(m[0])
		if (word.length > 1) out.push({ word, from, to: from + m[0].replace(/['’]+$/, '').length })
	}
	return out
}

/** A suggestion in the casing of the word it replaces (Teh → The, TEH → THE). */
export function caseLike(suggestion: string, word: string): string {
	if (word.length > 1 && word === word.toUpperCase() && word !== word.toLowerCase()) return suggestion.toUpperCase()
	if (word[0] && word[0] === word[0].toUpperCase() && word[0] !== word[0].toLowerCase()) return suggestion[0].toUpperCase() + suggestion.slice(1)
	return suggestion
}

/** The ways a word may be written and still be right: as typed, lowercase, Capitalized, CAPS. */
export function spellings(word: string): string[] {
	const lower = word.toLowerCase()
	return [...new Set([word, lower, lower[0]?.toUpperCase() + lower.slice(1), word.toUpperCase()])]
}
