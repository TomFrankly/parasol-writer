/**
 * The parts of ViewHost that load after the view: they are fetched while the browser is idle
 * once the view has drawn (`whenIdle`), or at once when one is wanted first, so the view's first
 * load carries only what draws its rows.
 */
import { lazy } from './parts/lazy.svelte'

export const hostDialogs = lazy(() => import('./host-dialogs'), "The view's menus and dialogs", { mark: 'menus' })
export const rowPages = lazy(() => import('./row-pages'), "The row's page", { mark: 'pages' })
export const toolbarPanels = lazy(() => import('./toolbar/panels'), "The toolbar's panels", { mark: 'panels' })
/** Trash (ViewHost's `trash`): its own chunk, so a view without it never fetches it. */
export const trashDialog = lazy(() => import('./TrashDialog.svelte'), 'Trash', { pick: (m) => m.default })
/** The CSV import's file checks (@parasolui/uploads' take, with DOMPurify), with the first file picked. */
export const uploadChecks = lazy(() => import('@parasolui/uploads/take'), 'The file checks')

/** The parts ViewHost can fetch while idle (its `preload` prop): menus and dialogs, toolbar panels, a row's page, the page's editor. */
export const PRELOAD_PARTS = ['menus', 'panels', 'pages', 'editor'] as const
export type PreloadPart = (typeof PRELOAD_PARTS)[number]
/** ViewHost's `preload`: `'idle'` every part, `'use'` none (each on first use), or the parts to fetch idle. */
export type Preload = 'idle' | 'use' | readonly PreloadPart[]
