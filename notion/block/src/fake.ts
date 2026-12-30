/** Stand-ins for Notion, for running the block in a plain browser tab. They answer as slowly as a server would. */
import { layout as built, type Layout } from './layout'
import { rowsOver, type LinkPage, type NoteSet, type RawNote, type RawState, type Tables, type Where } from './related'
import { ApiError, type Bodies, type Body, type Rows, type SavedSetting, type SettingsStore } from './types'

const wait = (ms = 180) => new Promise((r) => setTimeout(r, ms))

const SAMPLES: [string, string | null, string[], string][] = [
	['Everyday formatting', 'Notes', ['test'], '# A heading\n\nA paragraph with <b>bold</b>, <i>italic</i>, <code>code</code>, <span color="red">red</span>, <span color="blue_bg">highlighted</span> and a [link](https://example.com).\n\n- One\n- Two\n  - Inside two\n\n1. First\n2. Second\n\n- [ ] To do\n- [x] Done\n\n> A quote\n\n```js\nconst a = 1\n\nconst b = 2\n```\n\n---\n\nThe last line.'],
	['Notion-only blocks', 'Notes', ['test', 'notion'], 'Before.\n\n<callout icon="💡" color="yellow_bg">\nA callout\n</callout>\n\n<toggle>\nA toggle\n\nInside it\n</toggle>\n\nText with <span color="orange">orange</span> and <u>underline</u>.\n\n<p />\n\n| Name | Count |\n| --- | --- |\n| Apples | 3 |\n\n$$\nx^2\n$$\n\n<video source="https://www.youtube.com/watch?v=aqz-KE-bpKQ" color="blue">\nBig Buck Bunny\n</video>\n\n<pdf source="https://files.example/Report%20Q3.pdf"></pdf>\n\nAfter.'],
	['Trip plan', 'Projects', ['travel'], 'Pack light.\n\nBook the train.'],
	['Loose thought', null, [], 'A note in no folder.'],
]

/** The stand-in settings database, kept in the browser so a reload finds it. */
const SAVED = 'writer-notion:fake-settings'
const saved = () => JSON.parse(localStorage.getItem(SAVED) ?? '[]') as SavedSetting[]

const blue = (label: string) => ({ label, hue: 'blue' })
const idOf = (title: string) => `page-${title.toLowerCase().replace(/\W+/g, '-')}`

export function fakeNotion(layout: Layout = built): { rows: Rows; bodies: Bodies; settings: SettingsStore; tables: Tables; pages: Record<Where, LinkPage[]> } {
	const names = (from: (string | null)[]) => [...new Set(from.filter((x) => x !== null))]
	const page = (title: string, type?: string): LinkPage => ({ id: idOf(title), title, ...(type && { type }), parent: null })
	const folders = names(SAMPLES.map((s) => s[1])).map((t) => page(t, layout.folderTypes[0]))
	const tagPages = names(SAMPLES.flatMap((s) => s[2])).map((t) => page(t, layout.tagType ?? undefined))
	const pages: Record<Where, LinkPage[]> = { folders: layout.folders === 'database' ? folders : [], tags: [...(layout.folders === 'tags' ? folders : []), ...(layout.tags === 'database' ? tagPages : [])] }
	let rows: RawNote[] = SAMPLES.map(([title, folder, tags], i): RawNote => {
		const at = folder ? [idOf(folder)] : []
		return {
			id: `fake-${i}`,
			title,
			folder: layout.folders === 'select' ? folder : null,
			tags: layout.tags === 'select' ? tags.map(blue) : [],
			...(layout.folders === 'database' && { folderLinks: { ids: at } }),
			...(layout.tags === 'database' && { tagLinks: { ids: [...tags.map(idOf), ...(layout.folders === 'tags' ? at : [])] } }),
			icon: i === 2 ? { type: 'emoji', emoji: '🚆' } : null,
			cover: null,
			settings: '',
			created: `2026-12-0${i + 1}T10:00:00.000Z`,
			edited: new Date(Date.now() - i * 3_600_000).toISOString(),
		}
	})
	const text = new Map(SAMPLES.map(([, , , body], i) => [`fake-${i}`, body]))
	const trashed = new Map<string, RawNote>()
	const watching = new Set<(s: RawState) => void>()
	const tell = () => watching.forEach((fn) => fn({ status: 'ready', notes: rows, tags: [...pages.tags], folders: [...pages.folders], more: false }))
	const touch = (id: string, more: Partial<RawNote> = {}) => {
		rows = rows.map((r) => (r.id === id ? { ...r, ...more, edited: new Date().toISOString() } : r))
		tell()
	}
	const body = (id: string): Body => ({ markdown: text.get(id) ?? '', truncated: false, warnings: [] })
	const files = new Map<string, string>()
	const bodies: Bodies = {
		upload: async (file) => {
			await wait()
			const ref = `file-upload://${crypto.randomUUID()}`
			files.set(ref, URL.createObjectURL(file))
			return ref
		},
		read: async (id) => (await wait(), body(id)),
		change: async (id, change) => {
			await wait()
			const was = text.get(id) ?? ''
			if (change.type === 'replace_content') text.set(id, change.replace_content.new_str)
			else {
				let now = was
				for (const { old_str, new_str } of change.update_content.content_updates) {
					if (now.split(old_str).length !== 2) throw new ApiError('validation_error', 'old_str has to match one place')
					now = now.replace(old_str, () => new_str)
				}
				text.set(id, now)
			}
			// Notion drops the spaces at a paragraph's end.
			text.set(id, text.get(id)!.replace(/[ \t]+$/gm, ''))
			for (const [ref, url] of files) text.set(id, text.get(id)!.replaceAll(ref, url))
			touch(id)
			return body(id)
		},
		setIcon: async (id, icon) => (await wait(), touch(id, { icon: icon instanceof File ? { type: 'picture', src: URL.createObjectURL(icon) } : icon })),
		setCover: async (id, cover) => (await wait(), touch(id, { cover: cover instanceof File ? URL.createObjectURL(cover) : cover })),
		trash: async (id, inTrash) => {
			await wait()
			const gone = trashed.get(id)
			if (inTrash) {
				trashed.set(id, rows.find((r) => r.id === id)!)
				rows = rows.filter((r) => r.id !== id)
			} else if (gone) rows = [gone, ...rows]
			tell()
		},
	}
	const put = (s: NoteSet): Partial<RawNote> => ({
		...(s.title !== undefined && { title: s.title }),
		...(s.settings !== undefined && { settings: s.settings }),
		...(s.folder !== undefined && { folder: s.folder }),
		...(s.tags && { tags: s.tags.map(blue) }),
		...(s.folderLinks && { folderLinks: { ids: s.folderLinks } }),
		...(s.tagLinks && { tagLinks: { ids: s.tagLinks } }),
	})
	const tables: Tables = {
		watch: (fn) => {
			watching.add(fn)
			fn({ status: 'loading', notes: [], tags: [], folders: [], more: false })
			void wait().then(tell)
			return () => void watching.delete(fn)
		},
		create: async (s) => {
			await wait()
			const id = `fake-${Date.now()}`
			const now = new Date().toISOString()
			rows = [{ id, title: '', folder: null, tags: [], icon: null, cover: null, settings: '', created: now, edited: now, ...put(s) }, ...rows]
			tell()
			return id
		},
		update: async (id, s) => (await wait(), touch(id, put(s))),
		createPage: async (where, p) => {
			await wait()
			const id = `page-${crypto.randomUUID()}`
			pages[where].push({ id, ...p })
			tell()
			return id
		},
		updatePage: async (where, id, p) => {
			await wait()
			pages[where] = pages[where].map((x) => (x.id === id ? { ...x, ...p } : x))
			tell()
		},
		archivePage: async (where, id) => {
			await wait()
			pages[where] = pages[where].map((x) => (x.id === id ? { ...x, archived: true } : x))
			tell()
		},
		open: async () => {},
	}
	// For tests by hand: someone else changing a note's text, as in Notion.
	Object.assign(globalThis, { notionEdit: (id: string, markdown: string) => (text.set(id, markdown), touch(id)) })
	return {
		bodies,
		tables,
		pages,
		rows: rowsOver(tables, layout),
		settings: {
			load: async () => (await wait(), saved()),
			save: async (name, value, id) => {
				await wait()
				const to = id ?? `setting-${name}`
				localStorage.setItem(SAVED, JSON.stringify([...saved().filter((s) => s.id !== to), { id: to, name, value }]))
				return to
			},
		},
	}
}
