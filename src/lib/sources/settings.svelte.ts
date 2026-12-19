/**
 * Which sources a workspace's pickers offer (Settings › Sources): the icon picker's sets, and the
 * picture pickers' (covers, Paper Backgrounds). Kept per workspace, in this browser.
 *
 * Lucide, Emoji and Wikimedia Commons are always there. Tabler, Iconify and the Cleveland Museum
 * of Art are switches. A custom set is a list of pictures at a link (./custom-set). A source that
 * needs code of its own goes in `src/local/` (./local), which isn't part of the repo.
 */
import { persisted } from '@parasolui/ui/persisted'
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

/** The current workspace's sources. */
export const sourceSettings = persisted<SourceSettings>(workspaceKey(KEY), NO_SOURCES, { valid: validSources })

/** Another workspace's sources, to copy from; nothing when it has set none. */
export function sourcesOf(id: string): SourceSettings | null {
	try {
		const v: unknown = JSON.parse(localStorage.getItem(workspaceKey(KEY, id)) ?? 'null')
		return validSources(v) ? v : null
	} catch {
		return null
	}
}

/** The other workspaces that have sources of their own set. */
export const workspacesWithSources = () => workspaces.list.filter((w) => w.id !== workspaces.current && sourcesOf(w.id))

export const newSetId = () => Math.random().toString(36).slice(2, 10)
