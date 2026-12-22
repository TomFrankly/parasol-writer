/** Leaves the browser's own spell check on (see speller.ts). */
import type { Extension } from '@parasolui/editor'

export const keyboardSpells = (): boolean => true
export const spelling = (): Extension => ({ name: 'app-spelling', plugins: () => [] })
