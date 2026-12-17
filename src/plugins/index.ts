/** The plugins that come with the app, in the side pane's order. */
import { headings } from './headings'
import { noteInfo } from './info'
import { writingTimer } from './timer'
import { editHistory } from './history'
import { codeFiles } from './code'

export const BUILT_IN = [headings, noteInfo, writingTimer, editHistory, codeFiles]
