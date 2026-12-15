/**
 * Loads the code the views fetch on first use: every layout, a row's page and its editor, a card's page preview, the
 * menus, dialogs and toolbar panels, the rich text field and the date panel. From then on each
 * draws at once, so a test can render and look straight away, and an app that wants everything up
 * front can ask for it.
 */
import { loadLayouts } from './layouts'
import { pageEditor } from './page/page-editor'
import { pagePreview } from './gallery/page-preview'
import { datePanel, richField } from './parts/CellEditor.svelte'
import { hostDialogs, rowPages, toolbarPanels } from './host-later'

export const loadAll = () => Promise.all([loadLayouts(), pageEditor.load(), pagePreview.load(), richField.load(), datePanel.load(), hostDialogs.load(), rowPages.load(), toolbarPanels.load()])
