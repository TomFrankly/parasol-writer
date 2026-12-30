/** The database's rows through Notion's custom blocks SDK. Loaded only inside Notion (or its dev shell). */
import { initCustomBlock, type NotionRichTextItem } from '@notionhq/custom-blocks'
import { NotionDataSource } from '@notionhq/custom-blocks/data-sources'
import { createPage } from '@notionhq/custom-blocks/pages'
import { getTheme, subscribeToTheme } from '@notionhq/custom-blocks/preferences'
import { openExternalUrl, openPage } from '@notionhq/custom-blocks/navigation'
import { fromNotion } from './icons.palette'
import { everyRow, type Chunk } from './every-row'
import { layout } from './layout'
import { rowsOver, type LinkPage, type NoteSet, type RawNote, type Tables, type Where } from './related'
import { ApiError, type Rows, type SavedSetting, type SettingsStore } from './types'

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

/** (Text just written may come back as it was sent, without `plainText`.) */
const plainText = (items: readonly NotionRichTextItem[]) => items.map((t) => t.plainText ?? (t.text as { content?: string } | undefined)?.content ?? '').join('')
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

const done = (r: { status: string; error?: { message: string } }) => {
	if (r.status === 'error') throw new Error(r.error?.message ?? 'Notion couldn’t save it.')
}
type Data = Parameters<NonNullable<Parameters<ReturnType<NotionDataSource['createQuery']>['subscribe']>[0]['onSnapshot']>>[0]['items'][number]['data']
const linksOf = (data: Data, key: string) => {
	const p = data.getPropertyByKey(key)
	return p?.type === 'relation' && !p.restricted ? { ids: p.relation.map((x) => x.id), cut: 'hasMore' in p && !!p.hasMore } : undefined
}
const title = (t: string) => ({ type: 'title' as const, title: pieces(t) })
const relation = (ids: string[]) => ({ type: 'relation' as const, relation: ids.map((id) => ({ id })) })

/** The databases as they are: notes, and the tags' and folders' pages where they have databases of their own. */
function tables(): Tables {
	const notes = NotionDataSource.fromKey('notes')
	const wheres: Where[] = [...(layout.tags === 'database' ? (['tags'] as const) : []), ...(layout.folders === 'database' ? (['folders'] as const) : [])]
	const live = (key: string) => (layout.archived.includes(key as Where) ? [{ key: 'archived', checkbox: { equals: false } }] : [])
	const set = (s: NoteSet) => ({
		...(s.title !== undefined && { title: title(s.title) }),
		...(s.settings !== undefined && { settings: { type: 'rich_text' as const, richText: pieces(s.settings) } }),
		...(s.folder !== undefined && { folder: { type: 'select' as const, select: s.folder ? { name: s.folder } : null } }),
		...(s.tags && { tags: { type: 'multi_select' as const, multiSelect: s.tags.map((name) => ({ name })) } }),
		...(s.folderLinks && { folder: relation(s.folderLinks) }),
		...(s.tagLinks && { tags: relation(s.tagLinks) }),
	})
	const note = ({ page, data }: { page: { target: { pageId: string } }; data: Data }): RawNote => {
		const title = data.getPropertyByKey('title')
		const folder = data.getPropertyByKey('folder')
		const tags = data.getPropertyByKey('tags')
		const settings = data.getPropertyByKey('settings')
		return {
			id: page.target.pageId,
			title: title?.type === 'title' && !title.restricted ? plainText(title.title) : '',
			folder: folder?.type === 'select' && !folder.restricted ? (folder.select?.name ?? null) : null,
			tags: tags?.type === 'multi_select' && !tags.restricted ? tags.multiSelect.map((t) => ({ label: t.name, hue: !t.color || t.color === 'default' ? 'gray' : t.color })) : [],
			folderLinks: linksOf(data, 'folder'),
			tagLinks: linksOf(data, 'tags'),
			icon: fromNotion(data.icon, steady),
			cover: data.cover ? (data.cover.type === 'file' ? steady(data.cover.file) : data.cover.external.url) : null,
			settings: settings?.type === 'rich_text' && !settings.restricted ? plainText(settings.richText) : undefined,
			created: data.createdTime,
			edited: data.lastEditedTime,
		}
	}
	const link = ({ page, data }: { page: { target: { pageId: string } }; data: Data }): LinkPage => {
		const name = data.getPropertyByKey('title')
		const type = data.getPropertyByKey('type')
		const archived = data.getPropertyByKey('archived')
		return {
			id: page.target.pageId,
			title: name?.type === 'title' && !name.restricted ? plainText(name.title) : '',
			type: type?.type === 'select' && !type.restricted ? (type.select?.name ?? null) : null,
			parent: linksOf(data, 'parent')?.ids[0] ?? null,
			archived: data.isArchived || data.inTrash || (archived?.type === 'checkbox' && archived.checkbox === true),
			...(data.icon?.type === 'emoji' && { emoji: data.icon.emoji }),
		}
	}
	return {
		watch(onchange) {
			let all: Chunk<RawNote> = { status: 'loading', more: false, rows: [] }
			const pages = new Map<Where, Chunk<LinkPage>>()
			const tell = () => {
				const parts = [all, ...wheres.map((w) => pages.get(w))]
				const bad = parts.find((p) => p?.status === 'error')
				const status = bad ? 'error' : parts.every((p) => p?.status === 'ready') ? 'ready' : 'loading'
				onchange({ status, error: bad?.error, more: all.more, notes: all.rows, tags: pages.get('tags')?.rows ?? [], folders: pages.get('folders')?.rows ?? [], morePages: wheres.some((w) => pages.get(w)?.more) })
			}
			const stops = [
				everyRow<RawNote>(
					(before, onchunk) =>
						notes.createQuery({ filter: { and: [...live('notes'), ...(before ? [{ key: 'created', createdTime: { onOrBefore: before } }] : [])] }, sorts: [{ key: 'created', direction: 'descending' }] }).subscribe({
							limit: MOST,
							onSnapshot: (s) => onchunk({ status: s.status === 'success' ? 'ready' : s.status, more: s.hasMore, error: s.error?.message, rows: s.items.map(note) }),
						}),
					(now) => ((all = now), tell()),
				),
				...wheres.map((w) =>
					NotionDataSource.fromKey(w).createQuery().subscribe({
						limit: MOST,
						onSnapshot: (s) => {
							if (s.status === 'loading' && pages.has(w)) return
							pages.set(w, { status: s.status === 'success' ? 'ready' : s.status, more: s.hasMore, error: s.error?.message, rows: s.items.map(link) })
							tell()
						},
					}),
				),
			]
			return () => stops.forEach((stop) => stop())
		},
		create: async (s) => {
			const made = await createPage({ parent: notes, properties: set(s) })
			if (made.status === 'error') throw new Error(made.error.message)
			return made.page.target.pageId
		},
		update: async (id, s) => done(await notes.page(id).updateByKey({ properties: set(s) })),
		createPage: async (where, p) => {
			const made = await createPage({ parent: NotionDataSource.fromKey(where), properties: { title: title(p.title), ...(p.type && { type: { type: 'select' as const, select: { name: p.type } } }), ...(p.parent && { parent: relation([p.parent]) }) } })
			if (made.status === 'error') throw new Error(made.error.message)
			return made.page.target.pageId
		},
		updatePage: async (where, id, p) => done(await NotionDataSource.fromKey(where).page(id).updateByKey({ properties: { ...(p.title !== undefined && { title: title(p.title) }), ...(p.parent !== undefined && { parent: relation(p.parent ? [p.parent] : []) }) } })),
		archivePage: async (where, id) => done(await NotionDataSource.fromKey(where).page(id).archive()),
		open: async (id) => done(await openPage(notes.page(id), { mode: 'side_peek' })),
	}
}

export async function notion(ontheme: (dark: boolean) => void): Promise<{ rows: Rows; settings: SettingsStore }> {
	await initCustomBlock()
	const follow = (theme: string) => ontheme(theme === 'dark')
	follow(getTheme())
	subscribeToTheme(follow)
	return { rows: rowsOver(tables(), layout), settings: notionSettings() }
}

/** Opens a web address from Notion, which the frame can't do itself. */
export async function openUrl(url: string): Promise<void> {
	const done = await openExternalUrl(url)
	if (done.status === 'error') throw new ApiError(done.error.code, done.error.message)
}
