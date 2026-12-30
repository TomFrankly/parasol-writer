/** The Worker that publishes the block. It runs nothing itself: Notion serves the built page. */
import { Worker, type CustomBlockConfiguration } from '@notionhq/workers'

type Sources = NonNullable<CustomBlockConfiguration['dataSources']>
type Properties = NonNullable<Sources[string]['properties']>
type Layout = { folders: 'select' | 'database' | 'tags'; tags: 'select' | 'database'; tagType?: string | null; parents: boolean; archived: string[] }

/** Where folders and tags are kept (block/src/layout.ts). pack.mjs writes in the one that's being deployed. */
const layout: Layout = { folders: 'select', tags: 'select', parents: false, archived: [], ...JSON.parse(process.env.WRITER_LAYOUT || '{}') }

const title = { name: 'Name', type: 'title' } as const
const archived = (where: string): Properties => (layout.archived.includes(where) ? { archived: { name: 'Archived', type: 'checkbox' } } : {})
const parent: Properties = layout.parents ? { parent: { name: 'Parent', type: 'relation' } } : {}

const dataSources: Sources = {
	notes: {
		name: 'Notes',
		properties: {
			title,
			...(layout.folders !== 'tags' && { folder: { name: 'Folder', type: layout.folders === 'database' ? 'relation' : 'select' } }),
			tags: { name: 'Tags', type: layout.tags === 'database' ? 'relation' : 'multi_select' },
			settings: { name: 'Writer Settings', type: 'rich_text' },
			created: { name: 'Created', type: 'created_time' },
			...archived('notes'),
		},
	},
	preferences: { name: 'Preferences', properties: { name: title, value: { name: 'Value', type: 'rich_text' } } },
	...(layout.tags === 'database' && {
		tags: { name: 'Tags', properties: { title, ...((layout.folders === 'tags' || layout.tagType) && { type: { name: 'Type', type: 'select' } }), ...(layout.folders === 'tags' && parent), ...archived('tags') } },
	}),
	...(layout.folders === 'database' && { folders: { name: 'Folders', properties: { title, ...parent, ...archived('folders') } } }),
}
const foldersIn = { select: null, tags: 'tags', database: 'folders' }[layout.folders]

const worker = new Worker()
export default worker

worker.customBlock('writer', {
	name: 'Parasol Writer',
	description: 'Notes in a Notion database, in Parasol Writer',
	path: './block',
	command: 'npx vite build',
	output: 'dist',
	slashCommand: 'writer',
	dataSources,
	grants: [
		...Object.keys(dataSources).flatMap((key) => ['page.read', 'page.insert', 'page.update'].map((action) => ({ action, resource: `data_source:${key}` }))),
		// A folder deleted for good has its page archived.
		...(foldersIn ? [{ action: 'page.archive', resource: `data_source:${foldersIn}` }] : []),
		// Covers and paper backgrounds from Wikimedia Commons: its search, and its pictures.
		{ action: 'network.fetch', resource: 'https://commons.wikimedia.org' },
		{ action: 'network.fetch', resource: 'https://upload.wikimedia.org' },
		{ action: 'network.fetch', resource: 'https://thumb.wikimedia.org' },
		// YouTube videos: the player, the picture shown in its place under CRT Mode's glass, and Open on YouTube (Notion opens only the addresses given here).
		{ action: 'network.fetch', resource: 'https://www.youtube-nocookie.com' },
		{ action: 'network.fetch', resource: 'https://i.ytimg.com' },
		{ action: 'network.fetch', resource: 'https://www.youtube.com' },
		// Notion's file storage, so a PDF's Open opens the file. Without it, the note opens in Notion.
		{ action: 'network.fetch', resource: 'https://prod-files-secure.s3.us-west-2.amazonaws.com' },
		// Notes' text, and icons and covers: the SDK has no way to read or write it.
		{ action: 'network.fetch', resource: 'https://api.notion.com' },
	],
})
