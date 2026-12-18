/**
 * The writing modes on a row's page (ViewHost `writing`, ItemPage `writing`): Paper, Focus and
 * Hemingway mode (@parasolui/ui/writing's writingModes and writingSetting, @parasolui/editor's hemingway) and
 * whatever the app puts round them, the way a document app's page has them. Off unless an app
 * passes one; each part is optional.
 *
 * They are the person's own view of the page: an app keeps them in this browser (writingModes),
 * never in the row or its text, so someone else on the same page sees nothing change.
 */
import type { Snippet } from 'svelte'
import type { HemingwayOptions, SectionStep } from '@parasolui/editor'
import type { TextOptions } from '@parasolui/ui/writing'

export type PageWriting = {
	/** Paper mode for row `id`: its column on a sheet over a desk (PageShell `paper`). */
	paper?: (id: string) => boolean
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
	/** Paper mode's desk for row `id` (its own Paper Background, pageDesk.desk): PageShell `desk`. Default the app's. */
	desk?: (id: string) => { color: string; image: string | null } | undefined
	/** Paper mode: row `id`'s desk picture is being repositioned (PageShell `deskRepositioning`), and the page ending it. */
	deskRepositioning?: { on: (id: string) => boolean; set: (id: string, on: boolean) => void }
	/** In the page's bar before ⋯ (Exit focus mode, a pane's button). */
	bar?: Snippet<[string]>
	/** In the page's ⋯ menu, above Table of contents (the Writing submenu). */
	menu?: Snippet<[string]>
	/** Under the page, outside its scroll (the writing status line), with the text's word count. */
	status?: Snippet<[{ id: string; words: number; selected: number }]>
	/** Over the page (the floating timer in Focus mode). */
	over?: Snippet<[string]>
}
