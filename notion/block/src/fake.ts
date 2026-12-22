/** Stand-ins for Notion, for running the block in a plain browser tab. They answer as slowly as a server would. */
import { ApiError, type Bodies, type Body, type NoteRow, type Rows, type RowsState, type SavedSetting, type SettingsStore } from './types'

const wait = (ms = 180) => new Promise((r) => setTimeout(r, ms))

const SAMPLES: [string, string | null, string[], string][] = [
	['Everyday formatting', 'Notes', ['test'], '# A heading\n\nA paragraph with <b>bold</b>, <i>italic</i>, <code>code</code>, <span color="red">red</span>, <span color="blue_bg">highlighted</span> and a [link](https://example.com).\n\n- One\n- Two\n  - Inside two\n\n1. First\n2. Second\n\n- [ ] To do\n- [x] Done\n\n> A quote\n\n```js\nconst a = 1\n\nconst b = 2\n```\n\n---\n\nThe last line.'],
	['Notion-only blocks', 'Notes', ['test', 'notion'], 'Before.\n\n<callout icon="💡" color="yellow_bg">\nA callout\n</callout>\n\n<toggle>\nA toggle\n\nInside it\n</toggle>\n\nText with <span color="orange">orange</span> and <u>underline</u>.\n\n<p />\n\n| Name | Count |\n| --- | --- |\n| Apples | 3 |\n\n$$\nx^2\n$$\n\nAfter.'],
	['Trip plan', 'Projects', ['travel'], 'Pack light.\n\nBook the train.'],
	['Loose thought', null, [], 'A note in no folder.'],
]

/** The stand-in settings database, kept in the browser so a reload finds it. */
const SAVED = 'writer-notion:fake-settings'
const saved = () => JSON.parse(localStorage.getItem(SAVED) ?? '[]') as SavedSetting[]

export function fakeNotion(): { rows: Rows; bodies: Bodies; settings: SettingsStore } {
	let rows: NoteRow[] = SAMPLES.map(([title, folder, tags], i): NoteRow => ({ id: `fake-${i}`, title, folder, tags: tags.map((label) => ({ label, hue: 'blue' })), icon: i === 2 ? { type: 'emoji', emoji: '🚆' } : null, cover: null, settings: '', created: `2026-12-0${i + 1}T10:00:00.000Z`, edited: new Date(Date.now() - i * 3_600_000).toISOString() }))
	const text = new Map(SAMPLES.map(([, , , body], i) => [`fake-${i}`, body]))
	const trashed = new Map<string, NoteRow>()
	const watching = new Set<(s: RowsState) => void>()
	const tell = () => watching.forEach((fn) => fn({ status: 'ready', rows, more: false }))
	const touch = (id: string, more: Partial<NoteRow> = {}) => {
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
	// For tests by hand: someone else changing a note's text, as in Notion.
	Object.assign(globalThis, { notionEdit: (id: string, markdown: string) => (text.set(id, markdown), touch(id)) })
	return {
		bodies,
		rows: {
			watch: (fn) => {
				watching.add(fn)
				fn({ status: 'loading', rows: [], more: false })
				void wait().then(tell)
				return () => void watching.delete(fn)
			},
			create: async (title, folder) => {
				await wait()
				const id = `fake-${Date.now()}`
				rows = [{ id, title, folder, tags: [], icon: null, cover: null, settings: '', created: new Date().toISOString(), edited: new Date().toISOString() }, ...rows]
				tell()
				return id
			},
			rename: async (id, title) => (await wait(), touch(id, { title })),
			move: async (id, folder) => (await wait(), touch(id, { folder })),
			tag: async (id, tags) => (await wait(), touch(id, { tags: tags.map((label) => ({ label, hue: 'blue' })) })),
			setSettings: async (id, json) => (await wait(), touch(id, { settings: json })),
			open: async () => {},
		},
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
