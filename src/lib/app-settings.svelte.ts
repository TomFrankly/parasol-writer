/**
 * The app's own settings (Settings › General), remembered in this browser. The writing modes keep
 * theirs in the kit's writingSetting; these are the ones only Writer has.
 */
import { persisted } from '@parasolui/ui/persisted'
import { APP_KEY } from '../theme-options'

export type AppSettings = {
	/** Where a new note goes when the list shows a tag, not a folder (a folder id); null: the first folder. */
	defaultFolder: string | null
	/** A folder's list also shows the notes in the folders inside it. */
	subfolders: boolean
	/** The folder tree shows each folder's notes under it, and a folder opens in place (no notes list for it). */
	treeNotes: boolean
	/** The folder tree shows each folder's other files too (pictures, PDFs), mixed in with its notes. */
	treeFiles: boolean
	/** The folder tree's order: by name, or the last edited first. */
	treeSort: 'name' | 'modified'
	/** The folder tree puts a folder's folders before its notes and files. */
	foldersFirst: boolean
	/** Tooltips show on hover. */
	tooltips: boolean
	/** Motion is cut down to fades, whatever the system says. */
	reduceMotion: boolean
	/** Misspelled words are underlined. */
	spellcheck: boolean
	/** The spelling dictionary's language. */
	dictionary: string
	/** Plain Text Mode fills the pane instead of keeping to the text width. */
	plainFullWidth: boolean
	/** Plain Text Mode numbers its lines. */
	plainLineNumbers: boolean
	/** Plain Text Mode shows a minimap of the whole note along its right edge. */
	plainMinimap: boolean
	/** Code's colors (code blocks, Plain Text Mode, code files): a SYNTAX_THEMES id, or 'theme' for the app theme's own. */
	syntaxTheme: string
}

export const APP_SETTINGS_DEFAULTS: AppSettings = {
	defaultFolder: null,
	subfolders: false,
	treeNotes: false,
	treeFiles: true,
	treeSort: 'name',
	foldersFirst: true,
	tooltips: true,
	reduceMotion: false,
	spellcheck: true,
	dictionary: 'en_US',
	plainFullWidth: false,
	plainLineNumbers: false,
	plainMinimap: false,
	syntaxTheme: 'theme',
}

export const appSettings = persisted(`${APP_KEY}:settings`, APP_SETTINGS_DEFAULTS, { store: 'changes', sync: true })
