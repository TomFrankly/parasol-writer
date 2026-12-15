/**
 * Copy link to view (Notion's name), and pasting it into a page as a linked view.
 *
 * A view's menu (ViewTabs, SavedViews `copyLink`) puts three things on the clipboard:
 *
 * - `application/x-parasol-view+json` (VIEW_TYPE): which workspace and database, and the whole view as
 *   it's saved (layout, filters, sorts, grouping, each layout's properties, name). A paste event
 *   sees it when the copy went through a copy event (`execCommand('copy')`, the first try).
 * - `text/html`: a link to the view, named "Database › View", carrying the same payload in a
 *   `data-parasol-view` attribute, so a copy made with the async clipboard (where a custom type only
 *   reaches `navigator.clipboard.read()`) still pastes as a linked view.
 * - `text/plain`: the link alone, so a paste anywhere else (a text field, another app) is a link
 *   that opens the view.
 *
 * A page's editor that reads it (`readViewClip`) asks the app to make the linked view
 * (embed `DatabaseBlockHost.pasteView`): a copy of the view, its own from then on (`pastedView`).
 * When the app can't (another workspace, a database that's gone or not this person's to see), the
 * paste is the link.
 */
import { newId, type ViewConfig } from './core/view'

export const VIEW_TYPE = 'application/x-parasol-view+json'
const ATTR = 'data-parasol-view'

/** What Copy link to view puts on the clipboard. */
export type ViewClip = {
	v: 1
	/** The workspace the database is in ('' for an app with one). */
	workspace: string
	database: string
	/** The database's name when copied (the link's text; the block's name until it loads). */
	databaseName: string
	/** The view as it's saved. */
	view: ViewConfig
	/** The view's address (absolute). */
	link: string
}

/** The view as a clip carries it: what's saved, never what the reader is typing or the page it sits on. */
function bare(view: ViewConfig): ViewConfig {
	const copy = JSON.parse(JSON.stringify(view)) as ViewConfig
	copy.search = ''
	delete copy.page
	// The app's scope says what a view is about where it sits; it's never copied to another view (core/view).
	delete copy.scope
	return copy
}

export function makeViewClip(p: { workspace?: string | null; database: string; databaseName: string; view: ViewConfig; link: string }): ViewClip {
	return { v: 1, workspace: p.workspace ?? '', database: p.database, databaseName: p.databaseName, view: bare(p.view), link: p.link }
}

export const encodeViewClip = (clip: ViewClip): string => JSON.stringify(clip)

/** The clip from its text, or null when it isn't one. */
export function decodeViewClip(text: string | null | undefined): ViewClip | null {
	if (!text) return null
	try {
		const c = JSON.parse(text) as Partial<ViewClip>
		if (c?.v !== 1 || typeof c.database !== 'string' || !c.database || typeof c.link !== 'string') return null
		const v = c.view as Partial<ViewConfig> | undefined
		if (!v || typeof v !== 'object' || typeof v.id !== 'string' || typeof v.kind !== 'string' || !Array.isArray(v.fields)) return null
		return { v: 1, workspace: typeof c.workspace === 'string' ? c.workspace : '', database: c.database, databaseName: typeof c.databaseName === 'string' ? c.databaseName : '', view: c.view as ViewConfig, link: c.link }
	} catch {
		return null
	}
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The link's text: "Tasks › Board". */
export const viewClipLabel = (clip: ViewClip): string => [clip.databaseName, clip.view.name].filter(Boolean).join(' › ') || clip.link

/** The clip's HTML: a link to the view, with the clip in an attribute. */
export function viewClipHtml(clip: ViewClip): string {
	return `<a href="${escapeHtml(clip.link)}" ${ATTR}="${escapeHtml(encodeViewClip(clip))}">${escapeHtml(viewClipLabel(clip))}</a>`
}

/** The clip in a paste's data: its own type, else the HTML's attribute. Null when the paste isn't one. */
export function readViewClip(data: Pick<DataTransfer, 'getData'> | null | undefined): ViewClip | null {
	if (!data) return null
	const get = (type: string) => {
		try {
			return data.getData(type)
		} catch {
			return ''
		}
	}
	const own = decodeViewClip(get(VIEW_TYPE))
	if (own) return own
	const html = get('text/html')
	if (!html || !html.includes(ATTR)) return null
	if (typeof DOMParser !== 'undefined') {
		const doc = new DOMParser().parseFromString(html, 'text/html')
		return decodeViewClip(doc.querySelector(`[${ATTR}]`)?.getAttribute(ATTR))
	}
	return null
}

/**
 * A pasted view of the database: the copied one with a new id, the same name, layout, filters,
 * sorts, grouping and properties. From then on it's a view of its own; changing it leaves the one
 * it was copied from as it is.
 */
export function pastedView(clip: ViewClip): ViewConfig {
	const copy = bare(clip.view)
	copy.id = newId('view')
	return copy
}

/** A copy command whose event we fill: the only way a paste event sees our own type. */
function execCopy(clip: ViewClip): boolean {
	if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false
	let filled = false
	const fill = (e: ClipboardEvent) => {
		if (!e.clipboardData) return
		// Ours alone: an editor's own copy handling would write its selection over it.
		e.stopImmediatePropagation()
		e.preventDefault()
		e.clipboardData.setData('text/plain', clip.link)
		e.clipboardData.setData('text/html', viewClipHtml(clip))
		e.clipboardData.setData(VIEW_TYPE, encodeViewClip(clip))
		filled = true
	}
	document.addEventListener('copy', fill, true)
	try {
		return document.execCommand('copy') && filled
	} catch {
		return false
	} finally {
		document.removeEventListener('copy', fill, true)
	}
}

/** Puts the clip on the system clipboard (a copy event, else the async clipboard: HTML and the link, else the link). False when nothing worked. */
export async function copyViewClip(clip: ViewClip): Promise<boolean> {
	if (execCopy(clip)) return true
	const nav = typeof navigator !== 'undefined' ? navigator.clipboard : undefined
	if (nav?.write && typeof ClipboardItem !== 'undefined') {
		try {
			await nav.write([new ClipboardItem({ 'text/plain': new Blob([clip.link], { type: 'text/plain' }), 'text/html': new Blob([viewClipHtml(clip)], { type: 'text/html' }) })])
			return true
		} catch {
			// Refused: the link alone.
		}
	}
	if (nav?.writeText) {
		try {
			await nav.writeText(clip.link)
			return true
		} catch {
			return false
		}
	}
	return false
}
