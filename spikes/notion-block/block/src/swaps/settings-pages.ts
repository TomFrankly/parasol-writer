/** Settings without the pages that mean nothing in Notion: workspaces, backups, accounts, Writer's own spell check, Plain Text Mode. */
import { SETTINGS_PAGES as ALL } from '../../../../../src/settings-pages'

const OUT = new Set(['workspace', 'backups', 'account', 'spelling', 'plain'])
export const SETTINGS_PAGES = ALL.filter((p) => !OUT.has(p.id))
