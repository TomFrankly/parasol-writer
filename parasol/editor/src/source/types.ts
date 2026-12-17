/** The options MarkdownSource takes and the handle its `onready` gives. */
import type { EditorView } from '@codemirror/view'

/** What MarkdownSource makes its editor with. */
export type MarkdownSourceOptions = {
	/** The Markdown. */
	value: string
	/** The editor's accessible name ("Post body, Markdown"). */
	label: string
	/** Long lines wrap (default) instead of scrolling sideways. */
	wrap?: boolean
	/** The browser checks the spelling (default on, as a text field does). */
	spellcheck?: boolean
	readOnly?: boolean
	/** Shown while it is empty. */
	placeholder?: string
	/** The whole text after each change. */
	onchange?: (text: string) => void
	/**
	 * The app's own CodeMirror extensions, added after the editor's (line numbers, a minimap). A new
	 * list replaces the last one in place: the text, caret, scroll and undo stay.
	 */
	extensions?: readonly unknown[]
	/**
	 * Another language in place of Markdown: a CodeMirror extension with the language and its
	 * highlight style (a code file). Read when the editor is made.
	 */
	language?: unknown
	/**
	 * The text is edited elsewhere too (the same page in another pane): a new value comes in as just
	 * the change it is, so the caret, the selection, the scroll and this editor's undo stay, and undo
	 * here undoes only what was typed here. Off, a new value replaces the text and its undo.
	 */
	shared?: boolean
}

/** MarkdownSource's `onready`: the editor once CodeMirror has loaded. */
export type MarkdownSourceHandle = {
	/** The Markdown as it is now. */
	readonly text: string
	/** How many lines it has. */
	readonly lines: number
	focus(): void
	/** Opens the find bar (⌘F in the editor does the same). */
	find(): void
	/** The line (1-based) at a point of the window (client y), and how far down that line the point is (0..1). */
	lineAtY(clientY: number): { line: number; into: number }
	/** A line's top in the window (client y) and its height, wrapped lines included. */
	lineBox(line: number): { top: number; height: number }
	/** Puts the caret on a line (1-based), at a column. */
	select(line: number, column?: number): void
	/** CodeMirror's view, for anything else. */
	readonly view: EditorView
}
