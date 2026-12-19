/**
 * Which sources a workspace's pickers offer (Settings › Sources): the icon picker's sets, and the
 * image pickers' (covers, Paper Backgrounds).
 *
 * They are the workspace's own. A Notes or Block Tree workspace keeps them in its database
 * (`useWorkspaceStore`), so they are in its backups and go where it goes; a Markdown Files
 * workspace keeps them in this browser. Every workspace's are also copied to this browser, which is
 * what Copy Sources reads.
 *
 * Lucide, Emoji and Wikimedia Commons are always there. Tabler, Iconify and the Cleveland Museum
 * of Art are switches. A custom set is a list of pictures, at a link or from a file (./custom-set).
 */
import { APP_KEY } from '../../theme-options'
import { workspaceKey, workspaces } from '../workspace/workspaces.svelte'
import type { CustomSet } from './custom-set'

export type SourceSettings = {
	icons: { tabler: boolean; iconify: boolean; sets: CustomSet[] }
	pictures: { cleveland: boolean; sets: CustomSet[] }
}

export const NO_SOURCES: SourceSettings = { icons: { tabler: false, iconify: false, sets: [] }, pictures: { cleveland: false, sets: [] } }

const isSets = (v: unknown): v is CustomSet[] => Array.isArray(v) && v.every((s) => s && typeof s === 'object' && typeof (s as CustomSet).id === 'string' && typeof (s as CustomSet).name === 'string' && typeof (s as CustomSet).url === 'string')
export const validSources = (v: unknown): v is SourceSettings => {
	const s = v as SourceSettings | null
	return !!s && typeof s === 'object' && !!s.icons && !!s.pictures && typeof s.icons.tabler === 'boolean' && typeof s.icons.iconify === 'boolean' && isSets(s.icons.sets) && typeof s.pictures.cleveland === 'boolean' && isSets(s.pictures.sets)
}

const KEY = `${APP_KEY}:sources`

function local(id = workspaces.current): SourceSettings | null {
	try {
		const v: unknown = JSON.parse(globalThis.localStorage?.getItem(workspaceKey(KEY, id)) ?? 'null')
		return validSources(v) ? v : null
	} catch {
		return null
	}
}

/** Where a workspace with a database keeps its settings. */
export type SettingStore = { read(): Promise<unknown>; write(value: SourceSettings): void }
let store: SettingStore | null = null
let current = $state<SourceSettings>(local() ?? structuredClone(NO_SOURCES))

/** The current workspace's sources. Change them, then `saveSources()`. */
export const sourceSettings = {
	get current() {
		return current
	},
	set current(v: SourceSettings) {
		current = v
	},
}

/** Keeps what was changed: in the workspace's database when it has one, and in this browser. */
export function saveSources() {
	const snap = $state.snapshot(current) as SourceSettings
	store?.write(snap)
	try {
		localStorage.setItem(workspaceKey(KEY), JSON.stringify(snap))
	} catch {
		/* storage full or refused: the database's copy, or this window's, is what there is */
	}
}

/**
 * The workspace's database is open: its sources are the ones it holds. One that holds none takes
 * what this browser kept for it (from before they moved into the database). Resolves once read.
 */
export async function useWorkspaceStore(s: SettingStore) {
	store = s
	const kept: unknown = await s.read().catch((): unknown => undefined)
	if (validSources(kept)) current = kept
	else if (local()) s.write($state.snapshot(current) as SourceSettings)
}

/** Another workspace's sources, to copy from; nothing when this browser has none for it. */
export const sourcesOf = (id: string) => local(id)

/** The other workspaces that have sources of their own set. */
export const workspacesWithSources = () => workspaces.list.filter((w) => w.id !== workspaces.current && sourcesOf(w.id))

export const newSetId = () => Math.random().toString(36).slice(2, 10)
