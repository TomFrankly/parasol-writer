/** The database's rows through Notion's custom blocks SDK. Loaded only inside Notion (or its dev shell). */
import { initCustomBlock } from '@notionhq/custom-blocks'
import { NotionDataSource } from '@notionhq/custom-blocks/data-sources'
import { createPage } from '@notionhq/custom-blocks/pages'
import { getTheme, subscribeToTheme } from '@notionhq/custom-blocks/preferences'
import { openExternalUrl, openPage } from '@notionhq/custom-blocks/navigation'
import { fromNotion } from './icons.palette'
import type { NoteRow, Rows, SavedSetting, SettingsStore } from './types'

/** The most rows Notion gives one query. */
const MOST = 999

/** Notion signs a file's address anew with every answer: the one already shown stays until it's about to run out, so pictures don't load again. */
const signed = new Map<string, { url: string; until: number }>()
function steady(file: { url: string; expiryTime?: string }): string {
	if (!file.expiryTime) return file.url
	const path = file.url.split('?')[0]
	const had = signed.get(path)
	if (had && had.until - Date.now() > 5 * 60_000) return had.url
	signed.set(path, { url: file.url, until: Date.parse(file.expiryTime) })
	return file.url
}

const plainText = (items: readonly { plainText?: string }[]) => items.map((t) => t.plainText ?? '').join('')
/** The most characters Notion takes in one piece of text. */
const PIECE = 2000
const pieces = (value: string) => Array.from({ length: Math.ceil(value.length / PIECE) }, (_, i) => ({ type: 'text' as const, text: { content: value.slice(i * PIECE, (i + 1) * PIECE) } }))

/** The Preferences database, through the SDK: whoever looks at the block needs to be able to edit it. */
function notionSettings(): SettingsStore {
	const store = NotionDataSource.fromKey('preferences')
	return {
		load: () =>
			new Promise((done, fail) => {
				const late = setTimeout(() => fail(new Error('Notion took too long to answer.')), 8000)
				const stop = store.createQuery().subscribe({
					limit: MOST,
					onSnapshot: (s) => {
						if (s.status === 'loading') return
						clearTimeout(late)
						queueMicrotask(() => stop())
						if (s.status === 'error') return fail(new Error(s.error?.message ?? 'The Preferences database couldn’t be read.'))
						const rows = [...s.items].sort((a, b) => (a.data.lastEditedTime ?? '').localeCompare(b.data.lastEditedTime ?? ''))
						done(
							rows.flatMap(({ page, data }): SavedSetting[] => {
								const name = data.getPropertyByKey('name')
								const value = data.getPropertyByKey('value')
								if (name?.type !== 'title' || name.restricted || value?.type !== 'rich_text' || value.restricted) return []
								return [{ id: page.target.pageId, name: plainText(name.title), value: plainText(value.richText) }]
							}),
						)
					},
				})
			}),
		save: async (name, value, id) => {
			const text = { type: 'rich_text' as const, richText: pieces(value) }
			if (id) {
				const done = await store.page(id).updateByKey({ properties: { value: text } })
				if (done.status === 'error') throw new Error(done.error.message)
				return id
			}
			const made = await createPage({ parent: store, properties: { name: { type: 'title', title: pieces(name) }, value: text } })
			if (made.status === 'error') throw new Error(made.error.message)
			return made.page.target.pageId
		},
	}
}

export async function notion(ontheme: (dark: boolean) => void): Promise<{ rows: Rows; settings: SettingsStore }> {
	await initCustomBlock()
	const follow = (theme: string) => ontheme(theme === 'dark')
	follow(getTheme())
	subscribeToTheme(follow)
	const notes = NotionDataSource.fromKey('notes')
	const rows: Rows = {
		watch: (onchange) =>
			notes.createQuery().subscribe({
				limit: MOST,
				onSnapshot: (s) =>
					onchange({
						status: s.status === 'success' ? 'ready' : s.status,
						more: s.hasMore,
						error: s.error?.message,
						rows: s.items.map(({ page, data }): NoteRow => {
							const title = data.getPropertyByKey('title')
							const folder = data.getPropertyByKey('folder')
							const tags = data.getPropertyByKey('tags')
							const settings = data.getPropertyByKey('settings')
							return {
								id: page.target.pageId,
								title: title?.type === 'title' && !title.restricted ? plainText(title.title) : '',
								folder: folder?.type === 'select' && !folder.restricted ? (folder.select?.name ?? null) : null,
								tags: tags?.type === 'multi_select' && !tags.restricted ? tags.multiSelect.map((t) => ({ label: t.name, hue: !t.color || t.color === 'default' ? 'gray' : t.color })) : [],
								icon: fromNotion(data.icon, steady),
								cover: data.cover ? (data.cover.type === 'file' ? steady(data.cover.file) : data.cover.external.url) : null,
								settings: settings?.type === 'rich_text' && !settings.restricted ? plainText(settings.richText) : undefined,
								created: data.createdTime,
								edited: data.lastEditedTime,
							}
						}),
					}),
			}),
		create: async (title, folder) => {
			const made = await createPage({
				parent: notes,
				properties: { title: { type: 'title', title: [{ type: 'text', text: { content: title } }] }, ...(folder && { folder: { type: 'select', select: { name: folder } } }) },
			})
			if (made.status === 'error') throw new Error(made.error.message)
			return made.page.target.pageId
		},
		rename: async (id, title) => {
			const done = await notes.page(id).updateByKey({ properties: { title: { type: 'title', title: [{ type: 'text', text: { content: title } }] } } })
			if (done.status === 'error') throw new Error(done.error.message)
		},
		move: async (id, folder) => {
			const done = await notes.page(id).updateByKey({ properties: { folder: { type: 'select', select: folder ? { name: folder } : null } } })
			if (done.status === 'error') throw new Error(done.error.message)
		},
		tag: async (id, tags) => {
			const done = await notes.page(id).updateByKey({ properties: { tags: { type: 'multi_select', multiSelect: tags.map((name) => ({ name })) } } })
			if (done.status === 'error') throw new Error(done.error.message)
		},
		setSettings: async (id, json) => {
			const done = await notes.page(id).updateByKey({ properties: { settings: { type: 'rich_text', richText: pieces(json) } } })
			if (done.status === 'error') throw new Error(done.error.message)
		},
		open: async (id) => {
			const done = await openPage(notes.page(id), { mode: 'side_peek' })
			if (done.status === 'error') throw new Error(done.error.message)
		},
	}
	return { rows, settings: notionSettings() }
}

/** Opens a web address from Notion, which the frame can't do itself. */
export async function openUrl(url: string): Promise<void> {
	const done = await openExternalUrl(url)
	if (done.status === 'error') throw new Error(done.error.message)
}
