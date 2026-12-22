/**
 * A row's page's editor (ProseMirror and the rest of @parasolui/editor), in its own chunk. ViewHost
 * starts loading it once a view that opens its own pages is drawn, rather than at the first page,
 * and an app with no such view never loads it. A page opened before it's in gets its text late.
 */
import type PageEditor from '@parasolui/editor/page-editor'
import { lazy } from '../parts/lazy.svelte'

/**
 * ProseMirror's model first, in a chunk and a task of its own: as it starts it reads an Error's
 * stack (to tell V8), and the browser re-reads the whole file it's in for the stack's positions. In
 * the editor's chunk that was a million characters, 100 ms and more on a slow CPU; in its own, a tenth.
 * Keep this import first: entry-js.spec.ts fails if the model's chunk grows past 100 KB.
 */
export const pageEditor = lazy(
	async () => (await import('prosemirror-model'), import('@parasolui/editor/page-editor')),
	"The page's editor",
	{ pick: (m): typeof PageEditor => m.default, mark: 'editor' },
)

type Blockish = { type?: unknown; content?: unknown; childCount?: number; firstChild?: Blockish | null }

/**
 * Whether a row's page (`source.body`) has no text: none at all, or a document with no blocks or
 * one empty paragraph, as JSON or as a ProseMirror node. A page whose text can't be changed
 * (ViewHost's `readOnly` or `pageText="read"`) draws no editor for one, rather than an empty box.
 */
export function blankText(doc: unknown): boolean {
	if (doc == null) return true
	if (typeof doc !== 'object') return false
	const d = doc as Blockish
	if (typeof d.childCount === 'number') {
		const first = d.firstChild as { type: { name: string }; content: { size: number } } | null | undefined
		return d.childCount === 0 || (d.childCount === 1 && first?.type.name === 'paragraph' && first.content.size === 0)
	}
	const blocks = d.content
	if (blocks == null) return d.type === 'doc'
	if (!Array.isArray(blocks)) return false
	if (blocks.length === 0) return true
	const only = blocks.length === 1 ? (blocks[0] as Blockish) : null
	return !!only && only.type === 'paragraph' && (!Array.isArray(only.content) || only.content.length === 0)
}
