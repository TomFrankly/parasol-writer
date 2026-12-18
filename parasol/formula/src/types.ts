/**
 * Formula language types. Ambient so capture items and the editor can
 * share them without importing the engine.
 */

export type FormulaSpan = {
	from: number
	to: number
}

export type FormulaValueType =
	| 'text'
	| 'richtext'
	| 'number'
	| 'boolean'
	| 'date'
	| 'list'
	| 'empty'
	| 'any'
	/** One or more content blocks. Legal only as a whole formula block. */
	| 'blocks'
	/** A picture: a page image, a screenshot, or an image URL. */
	| 'image'

/** Where an image value comes from. */
export type FormulaImageSource =
	| 'thumbnail'
	| 'icon'
	| 'screenshotViewport'
	| 'screenshotFullPage'
	| 'url'

/** File type of an image, as `fileType()` returns it. Empty when unknown. */
export type FormulaImageFormat =
	| 'png'
	| 'jpg'
	| 'gif'
	| 'webp'
	| 'svg'
	| 'ico'
	| 'avif'
	| 'bmp'
	| ''

/**
 * What a loaded image is. `transparent` is absent while only the header has
 * been read. `broken` marks an image that could not be loaded: its size is 0.
 */
export type FormulaImageInfo = {
	format: FormulaImageFormat
	width: number
	height: number
	transparent?: boolean
	broken?: boolean
}

/**
 * An image reference. A screenshot has no `url` until it is taken, and the
 * capture only takes it when the formula's result or an image function
 * needs it. `info` is attached when it is already known.
 */
export type FormulaImage = {
	source: FormulaImageSource
	/** http(s), data: or blob: address. */
	url?: string
	/** Display name, e.g. "Apple Touch Icon 180x180". */
	label?: string
	info?: FormulaImageInfo
}

/** What a capture loader returns for one image. */
export type FormulaImageLoad = {
	/** The taken screenshot, or the image's address. */
	url?: string
	info: FormulaImageInfo
}

/** One formatted run. Absent flags mean plain. */
export type FormulaTextRun = {
	text: string
	bold?: boolean
	italic?: boolean
	strikethrough?: boolean
	underline?: boolean
	code?: boolean
	/** Notion color, or `color_background`. */
	color?: string
	link?: string
}

/**
 * The select option or related page a chip names. It rides on a text value,
 * so `if`, `ifs` and `list` hand it through unchanged, and a property can
 * match the result by ID even after the option is renamed. Text functions
 * return plain text without it.
 */
export type FormulaOptionTag = {
	id: string
	/** The property the option belongs to. */
	property: string
	color?: string
	icon?: string
}

export type FormulaValue =
	| { type: 'text'; value: string; option?: FormulaOptionTag }
	| { type: 'richtext'; value: FormulaTextRun[] }
	| { type: 'number'; value: number }
	| { type: 'boolean'; value: boolean }
	| { type: 'date'; value: { start: string; end: string | null } }
	| { type: 'list'; value: FormulaValue[] }
	| { type: 'blocks'; blocks: unknown[] }
	| { type: 'image'; value: FormulaImage }
	| { type: 'empty' }

export type FormulaError = {
	kind: 'syntax' | 'type' | 'unknownFunction' | 'arity' | 'runtime' | 'limit'
	message: string
	from: number
	to: number
}

export type FormulaRef = {
	id: string
	group?: string
	source?: string
	plugin?: string
	/** The generic page field a site field falls back to on other sites. */
	basicDataEquivalentGroup?: string
	icon?: string
	name?: string
	/** Select option color, for option chips. */
	color?: string
}

export type FormulaDocument = {
	version: 1
	/** Formula text. Each variable is a `{{ref:<key>}}` token. */
	source: string
	refs: Record<string, FormulaRef>
}

export type FormulaToken =
	| { type: 'ws'; value: string; from: number; to: number }
	| { type: 'ref'; key: string; from: number; to: number }
	| { type: 'string'; value: string; from: number; to: number }
	| { type: 'number'; value: number; from: number; to: number }
	| { type: 'ident'; value: string; from: number; to: number }
	| { type: 'op'; value: string; from: number; to: number }
	| { type: 'comment'; value: string; from: number; to: number }
	| { type: 'bad'; value: string; from: number; to: number }
	| { type: 'eof'; from: number; to: number }

export type FormulaNode = FormulaSpan &
	(
		| { kind: 'number'; value: number }
		| { kind: 'text'; value: string }
		| { kind: 'boolean'; value: boolean }
		| { kind: 'reference'; key: string }
		| { kind: 'list'; items: FormulaNode[] }
		| { kind: 'unary'; op: 'neg' | 'not'; expr: FormulaNode }
		| {
				kind: 'binary'
				op:
					| 'or'
					| 'and'
					| '=='
					| '!='
					| '<'
					| '>'
					| '<='
					| '>='
					| '+'
					| '-'
					| '*'
					| '/'
					| '%'
				left: FormulaNode
				right: FormulaNode
		  }
		| {
				kind: 'conditional'
				condition: FormulaNode
				then: FormulaNode
				else: FormulaNode
		  }
		| { kind: 'index'; expr: FormulaNode; index: FormulaNode }
		| {
				kind: 'call'
				name: string
				args: FormulaNode[]
				nameFrom: number
				nameTo: number
				chained: boolean
		  }
		| { kind: 'variable'; name: string }
		| { kind: 'error' }
	)

export type FormulaParam = {
	name: string
	type: FormulaValueType | FormulaValueType[]
	optional?: boolean
	/** Collects the remaining arguments. Only the last param. */
	variadic?: boolean
	description: string
}

export type FormulaCallContext = {
	fail: (message: string) => never
	/** Counts characters scanned by text and regex work. */
	charge: (characters: number) => void
	now: () => Date
	/** Records a type error on a source range and keeps checking. */
	markType: (message: string, from: number, to: number) => void
	/** See `FormulaEvalOptions.imageInfo`. */
	imageInfo?: (image: FormulaImage) => FormulaImageInfo | null | undefined
	/** The regex engine for this run (FormulaEvalOptions.regex). */
	regex?: FormulaRegexEngine
}

/** A lazy argument, with the source range of that argument. */
export type FormulaThunk = {
	(): FormulaValue
	from: number
	to: number
}

/** Eager values, or thunks for lazy functions (`if`, `ifs`, `and`, `or`). */
export type FormulaArg = FormulaValue | FormulaThunk

export type FormulaFunctionBase = {
	name: string
	aliases?: string[]
	category:
		| 'text'
		| 'logic'
		| 'number'
		| 'list'
		| 'date'
		| 'url'
		| 'blocks'
		| 'image'
	description: string
	/**
	 * `keep` leaves bold, italic, and links in place.
	 * `plain` returns text with those marks removed.
	 * The info card shows this as a pill.
	 */
	marks?: 'keep' | 'plain'
	/** Hover text for the marks pill. The standard sentence is used when this is absent. */
	marksNote?: string
	params: FormulaParam[]
	returns: FormulaValueType
	examples: { formula: string; result: string; error?: boolean }[]
	/** Receives unevaluated argument thunks: `if`, `ifs`, `and`, `or`, `ifError`. */
	lazy?: boolean
}

export type FormulaCallableSpec = FormulaFunctionBase & {
	impl: (args: FormulaArg[], ctx: FormulaCallContext) => FormulaValue
}

export type FormulaLetSpec = FormulaFunctionBase & { binding: 'let' | 'lets' }

export type FormulaEachSpec = FormulaFunctionBase & {
	binding:
		| 'map'
		| 'filter'
		| 'find'
		| 'findIndex'
		| 'some'
		| 'every'
		| 'count'
		| 'sort'
}

/**
 * One built-in. `description`, `params`, and `examples` are the
 * documentation source for the editor and for generated docs.
 * Token examples live in `docs.ts`, keyed by value type.
 * Separate arms so `binding` narrows: ordinary functions, `let` / `lets`,
 * and the list functions the evaluator runs itself.
 */
export type FormulaFunctionSpec = FormulaCallableSpec | FormulaLetSpec | FormulaEachSpec

export type FormulaRegistry = {
	get: (name: string) => FormulaFunctionSpec | undefined
	list: () => FormulaFunctionSpec[]
	chainableFor: (type: FormulaValueType | null) => FormulaFunctionSpec[]
}

export type FormulaEvalOptions = {
	registry: FormulaRegistry
	/** Looks up a `{{ref:<key>}}` token. Missing keys should return empty. */
	resolveVariable: (key: string) => FormulaValue
	now?: () => Date
	/**
	 * Type, arity, and unknown-function failures are recorded here and
	 * evaluation continues, so a later sibling can fail too. Runtime and
	 * limit failures still stop the formula.
	 */
	collect?: FormulaError[]
	/**
	 * Overrides for `{{ref:<key>}}` tokens. `let` names and `current` use a
	 * separate map inside the evaluator. Evaluation must not use globals.
	 */
	scope?: Record<string, FormulaValue>
	/**
	 * Details of an image that an image function asks about. Undefined means
	 * not loaded yet: `runFormula` then reports it as pending, and
	 * `runFormulaAsync` loads it and runs again. Null means it can't be loaded.
	 */
	imageInfo?: (image: FormulaImage) => FormulaImageInfo | null | undefined
	/** The regex engine; left out, the default (re2js from `@parasolui/formula`, none from `/core`). */
	regex?: FormulaRegexEngine
}

/** One match in progress (re2js's Matcher, the part formulas use). */
export type FormulaMatcher = {
	find(): boolean
	start(group?: number): number
	end(group?: number): number
	group(group?: number | string): string | null
	groupCount(): number
	namedGroups: Record<string, number>
}

/** A compiled pattern. */
export type FormulaPattern = {
	matcher(input: string): FormulaMatcher
	test(input: string): boolean
}

/** Compiles the patterns `test`, `match`, `replace` and `split` use; throws on a bad pattern. */
export type FormulaRegexEngine = {
	compile(pattern: string): FormulaPattern
}
