/**
 * Notes' text, icons and covers over the public API. The SDK can't read a page's text, upload an
 * image or take an icon or a cover off, so this needs a
 * token of its own: an internal connection's that has been given only the test database. It's kept in
 * this browser, in the block's own storage, and goes nowhere but api.notion.com.
 */
import { toNotion } from './icons.palette'
import { ApiError, type Bodies, type Body, type BodyChange } from './types'

const KEY = 'writer-notion-test:token'
export const token = {
	get: () => {
		try {
			return localStorage.getItem(KEY) ?? ''
		} catch {
			return ''
		}
	},
	/** False when the browser won't keep it (storage blocked in a frame): it lasts until a reload then. */
	set: (value: string): boolean => {
		try {
			if (value) localStorage.setItem(KEY, value)
			else localStorage.removeItem(KEY)
			return true
		} catch {
			return false
		}
	},
}

const API = 'https://api.notion.com/v1'
/**
 * Notion's Markdown has no way to name an uploaded file (it drops an address it doesn't know), so the
 * text goes with this address and the upload's id, and the block is then given the file.
 */
const PENDING = 'https://upload.invalid/'

export function notionBodies(key: () => string): Bodies {
	async function ask<T>(path: string, method: 'GET' | 'PATCH' | 'POST', body?: object | FormData, tries = 3): Promise<T> {
		const form = body instanceof FormData
		const res = await fetch(`${API}${path}`, {
			method,
			// A form names its own type, with the boundary the browser picks.
			headers: { Authorization: `Bearer ${key()}`, 'Notion-Version': '2026-12-01', ...(body && !form && { 'Content-Type': 'application/json' }) },
			...(body && { body: form ? body : JSON.stringify(body) }),
		})
		if ((res.status === 429 || res.status === 529) && tries > 0) {
			await new Promise((r) => setTimeout(r, Math.min(Number(res.headers.get('Retry-After')) || 1, 60) * 1000))
			return ask(path, method, body, tries - 1)
		}
		const got = (await res.json()) as T & { code?: string; message?: string }
		if (res.status === 401) throw new ApiError('unauthorized', 'Notion didn’t accept the connection token. Set another one in the Notion menu, at the bottom of the sidebar.')
		if (!res.ok) throw new ApiError(got.code ?? String(res.status), got.message ?? `Notion answered ${res.status}`)
		return got
	}
	type Markdown = { markdown?: string; truncated?: boolean; warnings?: { code: string; message?: string }[] }
	const text = (got: Markdown): Body => {
		if (got.markdown === undefined) throw new ApiError('no_markdown', 'Notion answered without the note’s text')
		return { markdown: got.markdown, truncated: !!got.truncated, warnings: (got.warnings ?? []).map((w) => (w.message ? `${w.code}: ${w.message}` : w.code)) }
	}
	async function upload(file: File) {
		const { id } = await ask<{ id: string }>('/file_uploads', 'POST', { mode: 'single_part', filename: file.name, content_type: file.type })
		const form = new FormData()
		form.set('file', file)
		await ask(`/file_uploads/${id}/send`, 'POST', form)
		return { type: 'file_upload', file_upload: { id } }
	}
	type Block = { id: string; type: string; has_children?: boolean; [type: string]: unknown }
	/** Gives the blocks that stand for an upload (see PENDING) the file itself, wherever they are in the page. */
	async function attach(parent: string, left: Set<string>): Promise<void> {
		for (let cursor = ''; left.size; ) {
			const got = await ask<{ results: Block[]; has_more: boolean; next_cursor: string | null }>(`/blocks/${parent}/children?page_size=100${cursor && `&start_cursor=${cursor}`}`, 'GET')
			for (const block of got.results) {
				const url = (block[block.type] as { external?: { url?: string } } | undefined)?.external?.url ?? ''
				if (url.startsWith(PENDING)) {
					await ask(`/blocks/${block.id}`, 'PATCH', { [block.type]: { file_upload: { id: url.slice(PENDING.length) } } })
					left.delete(url)
				}
				// A subpage's own blocks aren't this note's.
				if (block.has_children && left.size && !/^child_/.test(block.type)) await attach(block.id, left)
			}
			if (!got.has_more || !got.next_cursor) return
			cursor = got.next_cursor
		}
	}
	const read = async (id: string): Promise<Body> => text(await ask(`/pages/${id}/markdown?markdown_version=v2`, 'GET'))
	const page = async (id: string, change: object): Promise<void> => void (await ask(`/pages/${id}`, 'PATCH', change))
	return {
		read,
		change: async (id, change) => {
			const got = text(await ask(`/pages/${id}/markdown`, 'PATCH', { markdown_version: 'v2', ...change }))
			const left = new Set(got.markdown.match(new RegExp(`${PENDING.replaceAll('.', '\\.')}[\\w-]+`, 'g')))
			if (!left.size) return got
			await attach(id, left)
			return { ...(await read(id)), warnings: got.warnings }
		},
		setIcon: async (id, icon) => page(id, { icon: icon instanceof File ? await upload(icon) : icon && toNotion(icon) }),
		setCover: async (id, cover) => page(id, { cover: cover instanceof File ? await upload(cover) : cover && { type: 'external', external: { url: cover } } }),
		upload: async (file) => PENDING + (await upload(file)).file_upload.id,
		trash: (id, inTrash) => page(id, { in_trash: inTrash }),
	}
}
