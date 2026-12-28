/**
 * Folders' and tags' own icons (Change Icon), as the kit's icon value: a Lucide icon with a color,
 * an emoji or a picture. Kept in this browser, by folder id and tag name, not in the folder itself,
 * so picking one never writes a file into the person's notes. A folder renamed or moved keeps its
 * icon (`moved`).
 *
 * Each icon is drawn on a tile of its color's tint (the command palette's look); an uncolored icon
 * is gray. An emoji has a tile only when one was picked for it (the picker's Background); a
 * picture has none.
 */
import { persisted } from '@parasolui/ui/persisted'
import type { IconValue } from '@parasolui/ui/icon-value'
import type { Hue } from '@parasolui/tokens/hues'
import type { Folder, Workspace } from './workspace.svelte'

type Saved = { folders: Record<string, IconValue>; tags: Record<string, IconValue> }

const FOLDER: IconValue = { type: 'icon', name: 'lucide:folder' }
const TAG: IconValue = { type: 'icon', name: 'lucide:hash' }

class Icons {
	private saved = persisted<Saved>('parasol-writer:icons', { folders: {}, tags: {} }, { valid: (v) => !!v && typeof v === 'object' })

	/** A folder's icon, or the plain folder. */
	folder(id: string): IconValue {
		return this.saved.current.folders[id] ?? FOLDER
	}
	/** Whether a folder has an icon of its own. */
	hasFolder(id: string): boolean {
		return !!this.saved.current.folders[id]
	}
	/** A tag's icon (by its id, the lowercase name), or the plain #. */
	tag(id: string): IconValue {
		return this.saved.current.tags[id] ?? TAG
	}
	setFolder(id: string, icon: IconValue | null) {
		const all = { ...this.saved.current.folders }
		if (icon) all[id] = icon
		else delete all[id]
		this.saved.current.folders = all
	}
	setTag(id: string, icon: IconValue | null) {
		const all = { ...this.saved.current.tags }
		if (icon) all[id] = icon
		else delete all[id]
		this.saved.current.tags = all
	}
	/** Folders renamed or moved: their icons, and their folders' inside them, follow. */
	moved(move: (id: string | null) => string | null) {
		let changed = false
		const all: Record<string, IconValue> = {}
		for (const [id, icon] of Object.entries(this.saved.current.folders)) {
			const to = move(id) ?? id
			if (to !== id) changed = true
			all[to] = icon
		}
		if (changed) this.saved.current.folders = all
	}
}

export const icons = new Icons()

const OPEN: IconValue = { type: 'icon', name: 'lucide:folder-open' }
const DEVICE: IconValue = { type: 'icon', name: 'lucide:database' }
const LOCKED: IconValue = { type: 'icon', name: 'lucide:lock' }
const MEDIA: IconValue = { type: 'icon', name: 'lucide:image' }
/** Folders that hold pictures and files for notes (Writer's own, and Obsidian's and others' usual names). */
const MEDIA_NAMES = new Set(['attachments', 'attachment', 'assets', 'images', 'img', 'media', 'pictures', 'files', '_resources', 'resources'])
/**
 * A folder's icon: its own (Change Icon), else a folder (an image for one of pictures and files, as attachments; open while it's the one shown, when
 * `open`) or, for the folder kept in this browser, a database; a root waiting for access, a lock.
 */
export function folderIcon(ws: Workspace, f: Folder, open = false): IconValue {
	const r = f.parent === null ? ws.roots.find((x) => x.id === f.root) : undefined
	if (r && !r.fs) return LOCKED
	if (icons.hasFolder(f.id)) return icons.folder(f.id)
	if (r?.kind === 'private' || r?.kind === 'session' || r?.kind === 'database') return DEVICE
	if (f.parent !== null && MEDIA_NAMES.has(f.name.toLowerCase())) return MEDIA
	return open && ws.folder === f.id && ws.inFolder ? OPEN : FOLDER
}

/** An icon's tile hue: its color, gray for an uncolored icon, an emoji's background; none for a picture. */
export function tileHue(icon: IconValue): Hue | undefined {
	return icon.type === 'icon' ? (icon.color ?? 'gray') : icon.type === 'emoji' ? icon.background : undefined
}
/** A chip that stands for the icon's folder: its tile's hue, gray where it has no tile. */
export const chipHue = (icon: IconValue): Hue => tileHue(icon) ?? 'gray'
/** The tile, as the custom properties the CSS draws it from: its tint, and the ink for an uncolored icon. */
export function tileStyle(icon: IconValue): string | undefined {
	const hue = tileHue(icon)
	return hue ? `--pw-tile: var(--parasol-hue-${hue}-tint); --pw-tile-ink: var(--parasol-hue-${hue}-text)` : undefined
}
/** The icon in its tile's text color, where no tile is drawn (menus). */
export function tiledIcon(icon: IconValue): IconValue {
	const hue = tileHue(icon)
	return icon.type === 'icon' && hue ? { ...icon, color: hue } : icon
}
