/**
 * Formula sheet types. Ambient so the content editor and the bench
 * can share them without importing the sheet.
 */
import type { FormulaDocument, FormulaImage, FormulaImageLoad, FormulaRef, FormulaRegistry, FormulaValue } from '../types'

export type FormulaVariableOption = {
	/** Key used in `{{ref:<key>}}`. */
	key: string
	name: string
	/** This page's value, shown in the reference list. */
	value: string
	/**
	 * List section. Everyday page data stays in "Page data".
	 * Developer diagnostics use "Developer", which starts collapsed.
	 */
	section?: string
	ref: FormulaRef
	icon?: string
}

/**
 * The options of the property a formula fills (select, multi-select, status,
 * relation). The list offers them as one row that opens into the options.
 */
export type FormulaChoices = {
	/** The property's name, as in "Category options". */
	property: string
	/** Relations pick pages. */
	noun: 'option' | 'page'
	/** Choices for what the user typed. A relation searches its database. */
	find: (query: string) => FormulaRef[] | Promise<FormulaRef[]>
	/** Makes a choice with this name. Absent when the property can't (status). */
	create?: (name: string) => Promise<FormulaRef | null>
}

/** Whether the thing a chip points at can still be reached. */
export type FormulaRefStatus = {
	state: 'checking' | 'ok' | 'unreachable'
	/** Why it can't be reached, for the chip's tooltip and the sheet's error. */
	message?: string
}

export type FormulaEditorOptions = {
	value: FormulaDocument
	/** Page data the list offers. The host decides which items. */
	variables: FormulaVariableOption[]
	/** Resolves a ref for the preview and the page data values. */
	resolveVariable: (ref: FormulaRef) => FormulaValue
	registry?: FormulaRegistry
	/** Inline formulas cannot use functions that return blocks. */
	place?: 'block' | 'inline'
	/**
	 * Where the result is saved. Content stores numbers, yes/no values,
	 * dates, and lists as text. A date property keeps a date.
	 */
	host?: 'content' | 'date' | 'property'
	/** Options of the property this formula fills. */
	choices?: FormulaChoices
	/**
	 * Why the result can't fill the property, shown as the preview's error.
	 * Null when it can.
	 */
	checkResult?: (value: FormulaValue | null) => string | null
	/**
	 * Loads an image the preview's image functions ask about (Files, cover and
	 * icon formulas). The preview never takes a screenshot: it returns null.
	 */
	loadImage?: (image: FormulaImage) => Promise<FormulaImageLoad | null>
	/**
	 * Checks that the pages a formula's chips point at still exist. The sheet calls
	 * it for each chip it hasn't asked about (when it opens, and as chips are
	 * added) and shows the chip as checking until `report` answers. A chip
	 * reported unreachable is flagged, and the formula as a whole shows an error.
	 */
	checkRefs?: (
		refs: Record<string, FormulaRef>,
		report: (key: string, status: FormulaRefStatus) => void,
	) => void
	/** Called once, when the sheet closes by any route other than Discard. */
	onCommit: (value: FormulaDocument) => void
	onDiscard?: () => void
	/** Replaces the formula with its current result and closes the sheet. */
	onConvertToText?: (value: FormulaDocument) => void
}
