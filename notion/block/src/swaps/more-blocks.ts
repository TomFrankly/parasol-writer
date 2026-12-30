/** Notion's YouTube videos play in the note, and its PDFs open from it. */
import type { Extension } from '@parasolui/editor'
import { keptMedia } from '../kept-media.svelte'

export const moreBlocks: Extension[] = [keptMedia]
