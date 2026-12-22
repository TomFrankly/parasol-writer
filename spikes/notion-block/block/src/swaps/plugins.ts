/** The plugins without Page History: Notion keeps a page's history itself. */
import { NOTES_PLUGINS as ALL } from '../../../../../src/plugins/index'

export { BLOCK_PLUGINS, BUILT_IN } from '../../../../../src/plugins/index'
export const NOTES_PLUGINS = ALL.filter((p) => p.id !== 'page-history')
