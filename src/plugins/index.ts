/** The plugins that come with the app, in the side pane's order. */
import { headings } from './headings'
import { noteInfo } from './info'
import { writingTimer } from './timer'
import { editHistory } from './history'
import { codeFiles } from './code'

export const BUILT_IN = [headings, noteInfo, writingTimer, editHistory, codeFiles]

import { pageInfo } from './page-info'
/** A Block Tree's plugins: its pages aren't files, so the notes' tabs (file, tags, versions) don't apply. */
import { pageHistory } from './page-history'
export const BLOCK_PLUGINS = [pageInfo, writingTimer, pageHistory]
import { noteHeadings } from './note-headings'
/** A Notes workspace's: Headings first, as a Markdown workspace's side pane has it. */
export const NOTES_PLUGINS = [noteHeadings, pageInfo, writingTimer, pageHistory]
