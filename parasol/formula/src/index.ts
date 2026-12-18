/**
 * The formula language (./core) with re2js as its regex engine. Import `@parasolui/formula/core` instead
 * to leave re2js out (pattern functions then need an engine passed in).
 */
import { setDefaultRegexEngine } from './regex'
import { re2Regex } from './re2'

setDefaultRegexEngine(re2Regex)

export * from './core'
export { re2Regex } from './re2'
