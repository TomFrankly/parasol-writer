/** The schema a kept page is read with outside its editor (its headings, its word count): every block the editor can put in it, audio too. */
import { pageSchemaWith } from '@parasolui/editor'
import { audioEmbeds } from '../editor/audio-embeds.svelte'

export const pageSchema = pageSchemaWith({ footnotes: true, extensions: [audioEmbeds] })
