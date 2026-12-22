/** The Worker that publishes the block. It runs nothing itself: Notion serves the built page. */
import { Worker } from '@notionhq/workers'

const worker = new Worker()
export default worker

worker.customBlock('writer', {
	name: 'Parasol Writer',
	description: 'Notes in a Notion database, in Parasol Writer',
	path: './block',
	command: 'npx vite build',
	output: 'dist',
	slashCommand: 'writer',
	dataSources: {
		notes: {
			name: 'Notes',
			properties: {
				title: { name: 'Name', type: 'title' },
				folder: { name: 'Folder', type: 'select' },
				tags: { name: 'Tags', type: 'multi_select' },
				settings: { name: 'Writer Settings', type: 'rich_text' },
			},
		},
		preferences: {
			name: 'Preferences',
			properties: {
				name: { name: 'Name', type: 'title' },
				value: { name: 'Value', type: 'rich_text' },
			},
		},
	},
	grants: [
		{ action: 'page.read', resource: 'data_source:notes' },
		{ action: 'page.insert', resource: 'data_source:notes' },
		{ action: 'page.update', resource: 'data_source:notes' },
		{ action: 'page.read', resource: 'data_source:preferences' },
		{ action: 'page.insert', resource: 'data_source:preferences' },
		{ action: 'page.update', resource: 'data_source:preferences' },
		// Covers and paper backgrounds from Wikimedia Commons: its search, and its pictures.
		{ action: 'network.fetch', resource: 'https://commons.wikimedia.org' },
		{ action: 'network.fetch', resource: 'https://upload.wikimedia.org' },
		{ action: 'network.fetch', resource: 'https://thumb.wikimedia.org' },
		// Notes' text, and icons and covers: the SDK has no way to read or write it.
		{ action: 'network.fetch', resource: 'https://api.notion.com' },
	],
})
