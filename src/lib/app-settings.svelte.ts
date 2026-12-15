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
	/** Tooltips show on hover. */
	tooltips: boolean
	/** Motion is cut down to fades, whatever the system says. */
	reduceMotion: boolean
	/** Misspelled words are underlined. */
	spellcheck: boolean
	/** The spelling dictionary's language. */
	dictionary: string
}

export const APP_SETTINGS_DEFAULTS: AppSettings = {
	defaultFolder: null,
	subfolders: false,
	tooltips: true,
	reduceMotion: false,
	spellcheck: true,
	dictionary: 'en_US',
}

export const appSettings = persisted(`${APP_KEY}:settings`, APP_SETTINGS_DEFAULTS, { store: 'changes', sync: true })
