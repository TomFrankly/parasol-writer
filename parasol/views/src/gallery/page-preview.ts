/**
 * A card's "Page content" preview (the editor's PagePreview, with the page schema and ProseMirror),
 * in its own chunk: a view whose cards show a picture or no preview never loads it. A view that
 * draws page previews fetches it with its layout and draws its cards once both are in
 * (LazyLayout), so no card changes size as it arrives; a view switched to page previews later shows
 * each card's preview box, the size it will be, until the code is in, unless that box has no size
 * of its own (masonry whole pages: ViewHost holds its skeleton). If the code doesn't load, each box
 * says so with Try again.
 */
import type PagePreview from '@parasolui/editor/page-preview'
import { lazy } from '../parts/lazy.svelte'
import { cardPreview, type ViewConfig, type ViewKind } from '../core/view'

export const pagePreview = lazy(() => import('@parasolui/editor/page-preview'), "The page's preview", { pick: (m): typeof PagePreview => m.default })

/** The layouts that draw rows as cards (gallery/Card.svelte). A list's Page content is its text alone, with no editor code. */
const CARDS: ReadonlySet<ViewKind> = new Set(['gallery', 'board', 'graph'])

/** Whether the view draws a page on its cards, so its layout wants the preview's code to draw. */
export const drawsPagePreview = (view: ViewConfig) => CARDS.has(view.kind) && cardPreview(view).kind === 'content'
