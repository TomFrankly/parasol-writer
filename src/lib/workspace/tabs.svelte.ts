/**
 * The open tabs and their splits: the kit's ContentTabs (its DocLayout drawn by DocGroups), with
 * each tab's document a key for what it shows: a note (`note:<note id>`) or an attachment, any
 * other file in the folder (`file:<id>`).
 *
 * Kept in this browser (localStorage), so a reload opens the same tabs and splits. Note ids carry
 * their opened folder's id, so tabs of a folder that's closed, or a note that's gone, drop out on
 * the next start (`prune`). A rename or move re-keys them (`rekeyTabs`).
 */
import { ContentTabs, keepTabs, keptTabs, leaves } from '@parasolui/ui/tab-strip'
import { APP_KEY } from '../../theme-options'
import { workspaceKey } from './workspaces.svelte'

export type TabKind = 'note' | 'file'
export type TabDoc = { kind: TabKind; id: string }

const KEY = `${APP_KEY}:tabs`

export const tabKey = (kind: TabKind, id: string) => `${kind}:${id}`
/** What a tab's key shows. Tolerates none (a group's last tab closing is read once more as it goes). */
export function tabOf(key: string | undefined | null): TabDoc | null {
	if (!key) return null
	const at = key.indexOf(':')
	const kind = key.slice(0, at)
	return kind === 'note' || kind === 'file' ? { kind, id: key.slice(at + 1) } : null
}
/** The note a tab's key shows, or null. */
export const noteOfTab = (key: string | undefined | null): string | null => {
	const t = tabOf(key)
	return t?.kind === 'note' ? t.id : null
}
/** A note's or an attachment's tab: anything else kept (from a later version) is dropped. */
const isKey = (k: string) => /^(note|file):.+:/.test(k)

/** The tabs kept from last time (checked), and kept again as they change. */
export function noteTabs(storage: Storage | undefined = globalThis.localStorage): ContentTabs {
	// Each workspace has its own tabs.
	const key = workspaceKey(KEY)
	const tabs = new ContentTabs({ saved: keptTabs(key, isKey, storage) })
	keepTabs(tabs, key, storage)
	return tabs
}

/** Drops the tabs whose document no longer exists (a note deleted, its folder closed). */
export function pruneTabs(tabs: ContentTabs, exists: (key: string) => boolean): number {
	const gone = [...new Set(tabs.keys.filter((k) => !exists(k)))]
	for (const k of gone) tabs.forget(k)
	return gone.length
}

/** A note or file renamed or moved: its tabs (and its place in Reopen Closed Tab) follow it. */
export function rekeyTabs(tabs: ContentTabs, move: (id: string | null) => string | null) {
	const to = (key: string) => {
		const t = tabOf(key)
		if (!t) return key
		const id = move(t.id)
		return id && id !== t.id ? tabKey(t.kind, id) : key
	}
	for (const g of leaves(tabs.layout.root)) for (const t of g.tabs.tabs) if (to(t.doc) !== t.doc) t.doc = to(t.doc)
	const titles: Record<string, string> = {}
	for (const [k, v] of Object.entries(tabs.titles)) titles[to(k)] = v
	tabs.titles = titles
	if (tabs.closed.some((k) => to(k) !== k)) tabs.closed = tabs.closed.map(to)
}

/** The group whose bar is at the top left (the notes list's button goes there) and the top right (the side pane's). */
export function cornerGroups(tabs: ContentTabs): { first: string; last: string } {
	let a = tabs.layout.root
	while (a.kind === 'split') a = a.children[0]
	let b = tabs.layout.root
	while (b.kind === 'split') b = b.dir === 'row' ? b.children[b.children.length - 1] : b.children[0]
	return { first: a.id, last: b.id }
}
