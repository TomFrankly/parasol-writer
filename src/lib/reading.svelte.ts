import { persisted } from '@parasolui/ui/persisted'
import { READING_SPEED } from '@parasolui/ui/writing'

/** The reading speed (words a minute) for reading times: the status bar's, kept in this browser. */
export const reading = persisted<number>('parasol-writer:reading-speed', READING_SPEED, { valid: (v) => typeof v === 'number' && v >= 80 && v <= 400 })
