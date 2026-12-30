/** Notion's YouTube videos play in the note. */
import type { Extension } from '@parasolui/editor'
import { keptMedia } from '../kept-media.svelte'

export const moreBlocks: Extension[] = [keptMedia]
