/**
 * Databases in a Notes workspace (the sidebar's Databases section, Tasks, a folder turned into a
 * database) are put away for now: the app is notes, folders and tags. The code and what's stored
 * stay; this browser shows them again with `parasol-writer:notes-databases` set to `1`.
 */
export const NOTES_DATABASES = (() => {
	try {
		return localStorage.getItem('parasol-writer:notes-databases') === '1'
	} catch {
		return false
	}
})()
