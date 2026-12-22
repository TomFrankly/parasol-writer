/**
 * Workspaces: each is one kind of vault, and the switcher at the bottom of the sidebar moves between
 * them. A Markdown workspace works as a VS Code workspace does: it holds one or more folders (this
 * browser's storage, folders on disk), side by side, with no sync. A database workspace (later) is
 * one SQLite vault, kept in this browser first and synced once its owner signs in.
 *
 * The list and the current one are kept in this browser (localStorage). Each opened folder is saved
 * with the workspace it belongs to (handles-db), and what a workspace keeps for itself (its tabs) is
 * kept under its own key (`workspaceKey`). Switching reloads the window into the other workspace.
 */
import type { IconValue } from '@parasolui/ui/icon-value'
import { APP_KEY } from '../../theme-options'
import { keptHere, onDevice, thisPlace } from '../place'

/** Markdown Files, Notes (Markdown in a database here; `database` from before the name) or Block Tree. */
export type WorkspaceKind = 'markdown' | 'database' | 'blocks'
/** `icon`: the workspace's own icon in the switcher (an emoji, an icon, or a small picture kept as a data: address). */
/** `sync`: it's on an account (sync/sync.svelte.ts): its id there, and its name as the account last had it. */
export type WorkspaceInfo = { id: string; name: string; kind: WorkspaceKind; icon?: IconValue | null; sync?: { id: string; name?: string } }

/** The workspace everything opened before workspaces belongs to: its keys are the ones used then. */
export const FIRST = 'default'
const KEY = `${APP_KEY}:workspaces`

type Saved = { current: string; list: WorkspaceInfo[] }

function read(storage: Storage | undefined): Saved {
	const first: Saved = { current: FIRST, list: [{ id: FIRST, name: 'My Notes', kind: 'markdown' }] }
	try {
		const v = JSON.parse(storage?.getItem(KEY) ?? 'null') as Partial<Saved> | null
		const list = Array.isArray(v?.list) ? v.list.filter((w) => w && typeof w.id === 'string' && typeof w.name === 'string' && (w.kind === 'markdown' || w.kind === 'database' || w.kind === 'blocks')) : []
		if (!list.length) return first
		const current = list.some((w) => w.id === v?.current) ? v!.current! : list[0].id
		return { current, list }
	} catch {
		return first
	}
}

const newId = () => Math.random().toString(36).slice(2, 10)

export class Workspaces {
	list = $state<WorkspaceInfo[]>([])
	current = $state(FIRST)

	constructor(private storage: Storage | undefined = globalThis.localStorage) {
		const s = read(storage)
		this.list = s.list
		this.current = s.current
	}

	get info(): WorkspaceInfo {
		return this.list.find((w) => w.id === this.current) ?? this.list[0]
	}

	/** Where the workspaces' notes are kept, in words: "in this browser", or the phone app's "on this iPhone" (lib/place.ts). `title`: a button's title case. */
	readonly kept = keptHere
	/** The same without "in" or "on": "this browser", "this iPhone". */
	readonly place = thisPlace
	/** The phone app, which has no browser to name in what it says. */
	readonly onDevice = onDevice()

	private save() {
		try {
			this.storage?.setItem(KEY, JSON.stringify({ current: this.current, list: this.list }))
		} catch {
			/* storage full or refused: the list lasts until the window closes */
		}
	}

	/** Adds a workspace (not switched to). Its name is made unique among the others. */
	add(name: string, kind: WorkspaceKind): WorkspaceInfo {
		const w: WorkspaceInfo = { id: newId(), name: this.freeName(name.trim() || 'New Workspace'), kind }
		this.list = [...this.list, w]
		this.save()
		return w
	}

	rename(id: string, name: string) {
		const clean = name.trim()
		if (!clean) return
		this.list = this.list.map((w) => (w.id === id ? { ...w, name: clean } : w))
		this.save()
	}

	/** Sets a workspace's icon, or clears it (null): its name's first letter shows again. */
	setIcon(id: string, icon: IconValue | null) {
		this.list = this.list.map((w) => {
			if (w.id !== id) return w
			const { icon: _was, ...rest } = w
			return icon ? { ...rest, icon } : rest
		})
		this.save()
	}

	/** Notes which of an account's workspaces this one is; null when it no longer syncs. */
	setSync(id: string, sync: { id: string; name?: string } | null) {
		this.list = this.list.map((w) => {
			if (w.id !== id) return w
			const { sync: _was, ...rest } = w
			return sync ? { ...rest, sync } : rest
		})
		this.save()
	}
	/** Adds a workspace that came from an account, its notes already here. */
	bring(w: WorkspaceInfo) {
		this.list = [...this.list.filter((x) => x.id !== w.id), w]
		this.save()
	}

	/** Changes what a workspace is built on: only for one just made (a restored backup turned out to be a Block Tree). */
	setKind(id: string, kind: WorkspaceKind) {
		this.list = this.list.map((w) => (w.id === id ? { ...w, kind } : w))
		this.save()
	}

	/** Takes a workspace off the list (its notes stay where they are). Never the last one. */
	remove(id: string) {
		if (this.list.length < 2) return
		this.list = this.list.filter((w) => w.id !== id)
		if (this.current === id) this.current = this.list[0].id
		this.save()
	}

	/** Makes `id` the current workspace; the window reloads into it (`go`). */
	choose(id: string) {
		if (!this.list.some((w) => w.id === id)) return
		this.current = id
		this.save()
	}

	freeName(name: string) {
		const taken = new Set(this.list.map((w) => w.name.toLowerCase()))
		if (!taken.has(name.toLowerCase())) return name
		for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`.toLowerCase())) return `${name} ${n}`
	}
}

export const workspaces = new Workspaces()

/** A key for something each workspace keeps for itself: the first workspace keeps the key used before workspaces. */
export const workspaceKey = (key: string, id = workspaces.current) => (id === FIRST ? key : `${key}@${id}`)
