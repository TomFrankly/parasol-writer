import { folderIcon } from '../workspace/icons.svelte'
import type { Note, Workspace } from '../workspace/workspace.svelte'
import type { MoveTo } from './rows'

/** The folders a Markdown note can move to: the others in the folder that was opened, each by its path and with its own icon. */
export const movesOf = (ws: Workspace, n: Note, move: (to: string) => void): MoveTo[] =>
	ws.folders.filter((f) => f.root === n.root && f.id !== n.folder).map((f) => ({ id: f.id, label: ws.pathTo(f.id).map((x) => x.name).join(' › '), icon: folderIcon(ws, f), run: () => move(f.id) }))
