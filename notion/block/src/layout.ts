/**
 * Where folders and tags are kept in Notion. The deploy decides it (deploy.mjs) and the build puts it in:
 * - `select`: options of a property on the notes, Folder or Tags.
 * - `database`: pages of a database of their own, which the notes are related to.
 * - `tags` (folders only): pages of the tags database, told from tags by their Type.
 */
export type Layout = {
	folders: 'select' | 'database' | 'tags'
	tags: 'select' | 'database'
	/** With `tags`: the Types that are folders. A new folder gets the first. */
	folderTypes: string[]
	/** The Type a new tag gets, if any. */
	tagType: string | null
	/** The folders' database has a relation to the folder each is in. */
	parents: boolean
	/** Which databases have an Archived checkbox: what's archived isn't listed. */
	archived: ('notes' | 'tags' | 'folders')[]
}
export const PLAIN: Layout = { folders: 'select', tags: 'select', folderTypes: [], tagType: null, parents: false, archived: [] }

declare const __NOTION_LAYOUT__: Partial<Layout> | undefined
export const layout: Layout = { ...PLAIN, ...(typeof __NOTION_LAYOUT__ === 'undefined' ? {} : __NOTION_LAYOUT__) }
