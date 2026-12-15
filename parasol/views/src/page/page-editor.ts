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
