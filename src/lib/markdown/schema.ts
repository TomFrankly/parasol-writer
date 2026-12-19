/**
 * The schema notes are read and written with: the page editor's, with HTML comments and footnotes
 * as blocks, so `<!-- … -->` and `[^1]` in a file are kept as written, and `[[wiki links]]` read as
 * note chips. PageEditor gets the same options (`htmlComments`, `footnotes`, and NOTE_MARKDOWN in
 * its extensions), so its documents fit this schema.
 */
import { pageSchemaWith } from '@parasolui/editor/schema'
import { wikiLinks } from '../editor/note-links'
import { pdfEmbeds } from '../editor/pdf-embeds.svelte'
import { audioEmbeds } from '../editor/audio-embeds.svelte'
import { obsidianEmbeds } from '../editor/obsidian-embeds'

export const NOTE_EXTRAS = { htmlComments: true, footnotes: true } as const

/** Writer's own Markdown, in the notes' schema and the editor's: `[[wiki links]]` as note chips, `![[picture.png]]` as its picture, and a PDF's line as its viewer. */
export const NOTE_MARKDOWN = [wikiLinks, obsidianEmbeds, pdfEmbeds, audioEmbeds] as const

export const noteSchema = pageSchemaWith({ ...NOTE_EXTRAS, extensions: NOTE_MARKDOWN })
