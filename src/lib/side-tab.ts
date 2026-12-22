import { persisted } from '@parasolui/ui/persisted'

/** The side pane's open tab, kept in this browser: the pane's, a phone's sheet's and its card's. */
export const sideTab = persisted<string>('parasol-writer:side-tab', 'headings', { valid: (v) => typeof v === 'string' })
