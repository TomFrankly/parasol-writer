/**
 * The writing modes on a row's page (ViewHost `writing`, ItemPage `writing`): Paper, Focus and
 * Hemingway mode (@parasolui/ui/writing's writingModes and writingSetting, @parasolui/editor's hemingway) and
 * whatever the app puts round them, the way a document app's page has them. Off unless an app
 * passes one; each part is optional.
 *
 * They are the person's own view of the page: an app keeps them in this browser (writingModes),
 * never in the row or its text, so someone else on the same page sees nothing change.
 */
import type { ComponentProps, Snippet } from 'svelte'
import type PageEditor from '@parasolui/editor/page-editor'
import type { HemingwayOptions, SectionStep } from '@parasolui/editor'
import type { TextOptions } from '@parasolui/ui/writing'

/**
 * The page's editor's own options an app can turn on for a row's page (PageEditor's props of the
 * same names). Each is as PageEditor has it (off) unless given.
 */
export type PageEditorOptions = Partial<Pick<ComponentProps<typeof PageEditor>, 'find' | 'tableTools' | 'pictureBar' | 'footnotes' | 'toggleHeadings' | 'emoji' | 'menuItems' | 'onready' | 'services' | 'extensions' | 'placeholder'>>

export type PageWriting = {
	/** Paper mode for row `id`: its column on a sheet over a desk (PageShell `paper`). */
	paper?: (id: string) => boolean
	/** Row `id`'s own desk in Paper mode (its Paper Background, @parasolui/ui/writing's pageDesk.desk), or undefined for the app's (PageShell `desk`). */
	desk?: (id: string) => { color: string; image: string | null } | undefined
	/** Whether the desk picture's Reposition is open over row `id`'s desk, and how the page says it closed (PageShell `deskRepositioning`). */
	deskRepositioning?: {
		on: (id: string) => boolean
		set: (id: string, on: boolean) => void
	}
	/** Focus mode now: the bar slides away, the table of contents goes, and a side or center peek opens as a full page until it ends. */
	focus?: () => boolean
	/** The properties stay in Focus mode (writingSetting.focus.details); without it they step away. */
	details?: () => boolean
	/** Hemingway mode for row `id`: its options while on, null while off (PageEditor `hemingway`). */
	hemingway?: (id: string) => HemingwayOptions | null
	/** The page's bar hidden outside Focus mode too (writingSetting.view.toolbar off); it comes back at the top edge. */
	barHidden?: () => boolean
	/** Row `id`'s text (width, size, font): the app's settings with the page's own over them (pageText.text). Default writingSetting.text. */
	text?: (id: string) => TextOptions
	/**
	 * One heading's section of row `id` shown on its own (drilled into from the outline,
	 * "Focus this section"): its path of headings, outermost first, or null for the whole page. The
	 * page shows the heading path bar under its top bar and the heading as its title, and hands back
	 * a new path when the heading is renamed (here or by someone else), or null when it's gone. The
	 * person's own view, as the rest: kept in this browser, never in the row.
	 */
	section?: {
		path: (id: string) => SectionStep[] | null
		set: (id: string, path: SectionStep[] | null) => void
	}
	/**
	 * The editor options for row `id`'s page, as an app's own page passes them to PageEditor: Find
	 * (⌘F), the table tools, the picture bar, footnotes, toggle headings, the emoji list, the
	 * right-click menu's own items, the empty page's placeholder, and `onready` for the editor's
	 * handle. `services` and `extensions` given here are used in place of the source's
	 * (editorServices, editorExtensions). Read when the page opens.
	 */
	editor?: (id: string) => PageEditorOptions
	/** In the page's bar before ⋯ (Exit focus mode, a pane's button). */
	bar?: Snippet<[string]>
	/** In the page's ⋯ menu, above Table of contents (the Writing submenu). */
	menu?: Snippet<[string]>
	/** Under the page, outside its scroll (the writing status line), with the text's word count. */
	status?: Snippet<[{ id: string; words: number; selected: number }]>
	/** Over the page (the floating timer in Focus mode). */
	over?: Snippet<[string]>
}
