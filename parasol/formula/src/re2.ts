/**
 * re2js as the formula regex engine: linear-time matching (no backtracking), so a user's pattern
 * can't hang a browser tab, a Node server or a Worker. `@parasolui/formula` makes it the default; an app
 * that has no pattern formulas can import `@parasolui/formula/core` instead and leave re2js out.
 */
import { RE2JS } from 're2js'
import type { FormulaRegexEngine } from './types'

export const re2Regex: FormulaRegexEngine = {
	compile: (pattern) => RE2JS.compile(pattern),
}
