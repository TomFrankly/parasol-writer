/**
 * The formula language with no regex engine of its own: lex, parse, type-check and evaluate, and
 * the built-in functions. No DOM, no Svelte, no eval: it runs in a browser, Node or a Worker.
 * Pattern functions need an engine (`regex` in the run's options, or `setDefaultRegexEngine`);
 * `@parasolui/formula` is this with re2js as the default.
 */
export {
	EMPTY,
	FORMULA_LIMITS,
	FormulaFailure,
	formatFormulaValue,
	formulaLiteral,
	imageName,
	makeImage,
	makeBoolean,
	makeDate,
	makeList,
	makeNumber,
	makeRichText,
	makeText,
	textOf,
	textRuns,
	typeLabel,
	valuesEqual,
} from './values'
export { lexFormula } from './lexer'
export { parseFormula } from './parser'
export { evaluateFormula, prepareFormula, runFormula, runFormulaAsync, runParsedFormula } from './evaluator'
export type { FormulaAsyncOptions, FormulaAsyncRun, FormulaRun, ParsedFormula } from './evaluator'
export { setDefaultRegexEngine } from './regex'
export type * from './types'
export {
	BROKEN_IMAGE,
	FormulaImagePending,
	imageKey,
	rgbaHasTransparency,
	sniffDataUrl,
	sniffImageBytes,
	sniffSvg,
} from './image'
export {
	FORMULA_CATEGORIES,
	builtinFormulaFunctions,
	builtinFormulaRegistry,
	createFormulaRegistry,
} from './registry'
export { parseISODate } from './functions/date'
export { graphemes, textLength } from './text'
export {
	FORMULA_IMAGE_TOKENS,
	FORMULA_TOKEN_EXAMPLES,
	tokenDocExamples,
	type FormulaDocExample,
} from './docs'
