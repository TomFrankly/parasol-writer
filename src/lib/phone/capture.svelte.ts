/**
 * A phone's Home in a Notes workspace: the folder its captures go to, what it lists (the recent
 * notes, the counts on its tiles), and the captures themselves: a note made with a name and text
 * in one go, and a recording that makes its own note.
 */
import { persisted } from '@parasolui/ui/persisted'
import { hasRow } from '@parasolui/views/core'
import { workspaceKey } from '../workspace/workspaces.svelte'
import { TAG, blockTree, rowKey, rowOf } from '../blocks/block-tree.svelte'
import type { RecordingTarget } from '../recorder/recorder.svelte'
import { blockTexts, captureFolder, captureTitle, firstLine, type Found } from './home'

/** The folder picked for captures, kept on this device for this workspace. */
const picked = persisted<string>(workspaceKey('parasol-writer:capture-folder'), '')

export type HomeNote = { key: string; title: string; line: string; when: string | null; audio: boolean }
export type HomeCounts = { all: number; bookmarks: number; folders: number; tags: number }

const folderList = () => blockTree.folders().map((f) => ({ id: f.id, title: f.title || 'Untitled' }))

type NoteRow = { key: string; folder: string; title: string; when: string | null; tags: string[]; opening: () => unknown }

/** Every note of every folder read so far. */
function rows(): NoteRow[] {
	const out: NoteRow[] = []
	for (const f of blockTree.folders()) {
		const db = blockTree.dbs.get(f.id)
		if (!db.loaded) continue
		const s = db.source
		const name = s.fields.find((x) => x.primary)
		const has = (id: string) => s.fields.some((x) => x.id === id)
		const label = new Map((s.fields.find((x) => x.id === 'tags')?.options ?? []).map((o) => [o.id, o.label.toLowerCase()]))
		for (const row of s.rows) {
			const tags = has('tags') ? s.cell(row, 'tags').value : null
			out.push({
				key: rowKey(f.id, row),
				folder: f.id,
				title: (name ? String(s.cell(row, name.id).value ?? '') : '') || 'Untitled',
				when: ((has('edited') ? s.cell(row, 'edited').value : null) ?? (has('created') ? s.cell(row, 'created').value : null)) as string | null,
				tags: Array.isArray(tags) ? tags.map((t) => label.get(String(t)) ?? String(t)) : [],
				opening: () => s.opening(row),
			})
		}
	}
	return out
}

export const phoneHome = {
	/** The folders captures can go to. */
	folders: folderList,
	/** The folder captures go to (its id), or null in a workspace with no folder yet. */
	get folder(): string | null {
		return captureFolder(picked.current, folderList())
	},
	set folder(id: string | null) {
		picked.current = id ?? ''
	},
	/** That folder's name, for "To Inbox". */
	get folderName(): string {
		const id = this.folder
		return (id && blockTree.get(id)?.title) || 'Inbox'
	},
	/** The newest notes, by their last edit. */
	recent(n = 3): HomeNote[] {
		return rows()
			.sort((a, b) => (b.when ?? '').localeCompare(a.when ?? ''))
			.slice(0, n)
			.map((r) => {
				const body = r.opening()
				return { key: r.key, title: r.title, line: firstLine(body), when: r.when, audio: blockTexts(body, 1)[0] === 'Recording' }
			})
	},
	counts(): HomeCounts {
		const live = new Set(blockTree.rowKeys())
		return { all: rows().length, bookmarks: blockTree.bookmarks().filter((k) => live.has(k)).length, folders: blockTree.folders().length, tags: blockTree.tags().length }
	},
	/** How many notes a folder has, once it has been read. */
	folderCount(id: string): number | undefined {
		const db = blockTree.dbs.get(id)
		return db.loaded ? db.source.rows.length : undefined
	},
	/** The notes that have `query`, in one folder or tag (`within`: a folder's id, or `tag:<name>`), or everywhere: the best 100, and how many there are. */
	async search(query: string, within: string | null = null): Promise<{ notes: Found[]; total: number }> {
		const scope = within?.startsWith(TAG) ? { tag: within.slice(TAG.length) } : within ? { db: within } : {}
		const { hits, total } = await blockTree.search(query, { notes: true, limit: 100, ...scope })
		return { notes: hits.map((h) => ({ key: h.id, title: h.title || 'Untitled', line: h.snippet, when: new Date(h.modified).toISOString() })), total }
	},
}

/** The folder a capture goes to, made (Inbox) in a workspace that has none. */
const folderFor = (id?: string | null) => (id && blockTree.get(id)?.folder ? id : null) ?? phoneHome.folder ?? blockTree.newFolder('Inbox')

/**
 * Makes a note with its name and text in `folder` (else the capture folder), with `tag` on it when
 * given. Resolves to the note's key, or null when it couldn't be made.
 */
export async function addNote(init: { title: string; body?: unknown; folder?: string | null; tag?: string | null }): Promise<string | null> {
	const folder = folderFor(init.folder)
	const db = blockTree.dbs.get(folder)
	await db.ready
	const s = db.source
	const row = s.addRow()
	if (!row) return null
	const name = s.fields.find((f) => f.primary)
	const edits: { row: string; field: string; value: unknown }[] = []
	if (name) edits.push({ row, field: name.id, value: init.title })
	const tags = init.tag ? s.fields.find((f) => f.id === 'tags' && f.type === 'multi') : undefined
	if (tags && init.tag) {
		const have = [...(tags.options ?? [])]
		let option = have.find((o) => o.label.toLowerCase() === init.tag!.toLowerCase())
		if (!option) {
			option = { id: crypto.randomUUID().slice(0, 8), label: init.tag, hue: 'gray' }
			s.updateField(tags.id, { options: [...have, option] })
		}
		edits.push({ row, field: tags.id, value: [option.id] })
	}
	if (edits.length) s.write(edits as Parameters<typeof s.write>[0], 'New note')
	if (init.body) s.setBody(row, init.body)
	return rowKey(folder, row)
}

type Doc = { type: 'doc'; content: unknown[] }
const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })

/**
 * Where a recording started from Home (or a list) goes: a note of its own, named for the day, with
 * the audio and then its words. `made` hears the note's key once the audio is in it.
 */
export function voiceNote(where: { folder?: string | null; tag?: string | null }, made: (key: string) => void): RecordingTarget {
	let key: string | null = null
	return {
		save: (file) => blockTree.saveFile(file),
		insert(src, name) {
			const doc: Doc = { type: 'doc', content: [{ type: 'audio', attrs: { src, name } }, { type: 'paragraph' }] }
			void addNote({ title: captureTitle('recording', new Date()), body: doc, ...where }).then((k) => {
				key = k
				if (k) made(k)
			})
		},
		transcript(src, parts) {
			const write = async () => {
				const at = rowOf(key)
				if (!at || !parts.length) return
				const s = blockTree.dbs.get(at.db).source
				await s.loadBody(at.row)
				if (!hasRow(s, at.row)) return
				// After its audio block, in the note as it is now (it may have been opened and typed in since).
				const doc = (JSON.parse(JSON.stringify(s.body(at.row) ?? { type: 'doc', content: [] })) as Doc)
				const content = [...(doc.content ?? [])] as { type?: string; attrs?: { src?: string } }[]
				const i = content.findIndex((b) => b.type === 'audio' && b.attrs?.src === src)
				content.splice(i < 0 ? content.length : i + 1, 0, ...parts.map(paragraph))
				s.setBody(at.row, { ...doc, content })
			}
			// The note is made a moment after `insert` (its folder may still be opening).
			if (key) void write()
			else setTimeout(() => void write(), 500)
		},
	}
}
