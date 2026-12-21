/** The workspace types, as New Workspace and Settings › Workspace name them. */
import type { WorkspaceKind } from './workspaces.svelte'
import { keptHere, onDevice } from '../place'

export type WorkspaceKindInfo = { kind: WorkspaceKind; icon: string; title: string; text: string; soon?: boolean }
export const WORKSPACE_KINDS: WorkspaceKindInfo[] = [
	{ kind: 'markdown', icon: 'lucide:file-text', title: 'Markdown Files', text: `Plain .md files in folders ${onDevice() ? keptHere() : 'on this device or in this browser'}. ${onDevice() ? 'Export them to open them in Obsidian or any app' : 'Open them in Obsidian or any app'}. Several folders can sit side by side.` },
	{ kind: 'database', icon: 'lucide:notebook-pen', title: 'Notes', text: `Markdown notes in folders, kept in a database ${keptHere()}. No account needed; sync comes later.` },
	{ kind: 'blocks', icon: 'lucide:list-tree', title: 'Block Tree', text: `Pages inside pages, made of blocks, as in Notion. Kept in a database ${keptHere()}.` },
]
export const workspaceKind = (kind: WorkspaceKind) => WORKSPACE_KINDS.find((k) => k.kind === kind) ?? WORKSPACE_KINDS[0]

/** An uploaded workspace icon, made small enough to keep with the list of workspaces: a 96px PNG as a data: address. */
export async function smallIcon(file: File, size = 96): Promise<string> {
	const bitmap = await createImageBitmap(file)
	const scale = Math.max(size / bitmap.width, size / bitmap.height)
	const canvas = document.createElement('canvas')
	canvas.width = canvas.height = size
	const w = bitmap.width * scale
	const h = bitmap.height * scale
	canvas.getContext('2d')!.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h)
	bitmap.close()
	return canvas.toDataURL('image/png')
}
