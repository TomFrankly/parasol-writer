/**
 * The schema notes are read and written with: the page editor's, with HTML comments and footnotes
 * as blocks, so `<!-- … -->` and `[^1]` in a file are kept as written. PageEditor gets the same
 * options (`htmlComments`, `footnotes`), so its documents fit this schema.
 */
import { pageSchemaWith } from '@parasolui/editor/schema'

export const NOTE_EXTRAS = { htmlComments: true, footnotes: true } as const

export const noteSchema = pageSchemaWith(NOTE_EXTRAS)
