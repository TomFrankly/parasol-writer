import { afterEach, expect, test, vi } from 'vitest'
import { notionBodies } from './bodies'

afterEach(() => vi.unstubAllGlobals())

test('gives an image in a list the file that was uploaded for it', async () => {
	const asked: string[] = []
	let markdown = ''
	vi.stubGlobal('fetch', async (url: string, init: { method: string; body?: string | FormData }) => {
		const path = url.replace('https://api.notion.com/v1', '')
		const body = typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, never>) : null
		asked.push(`${init.method} ${path}`)
		const answer = (): unknown => {
			if (path === '/file_uploads') return { id: 'up-1' }
			if (path.startsWith('/pages/')) {
				if (init.method === 'PATCH') markdown = (body!.replace_content as { new_str: string }).new_str
				return { markdown, truncated: false }
			}
			if (path.startsWith('/blocks/p/children')) return { results: [{ id: 'sub', type: 'child_page', has_children: true, child_page: {} }, { id: 'li', type: 'bulleted_list_item', has_children: true, bulleted_list_item: {} }], has_more: false, next_cursor: null }
			if (path.startsWith('/blocks/li/children')) return { results: [{ id: 'img', type: 'image', image: { type: 'external', external: { url: 'https://upload.invalid/up-1' } } }], has_more: false, next_cursor: null }
			if (path === '/blocks/img') markdown = markdown.replace('https://upload.invalid/up-1', `https://files/${(body!.image as { file_upload: { id: string } }).file_upload.id}`)
			return {}
		}
		return { ok: true, status: 200, headers: new Headers(), json: async () => answer() }
	})
	const bodies = notionBodies(() => 'x')
	const ref = await bodies.upload(new File(['a'], 'a.png', { type: 'image/png' }))
	const got = await bodies.change('p', { type: 'replace_content', replace_content: { new_str: `- One\n  ![](${ref})` } })
	expect(got.markdown).toBe('- One\n  ![](https://files/up-1)')
	expect(asked.filter((a) => a.includes('/blocks/'))).toEqual(['GET /blocks/p/children?page_size=100', 'GET /blocks/li/children?page_size=100', 'PATCH /blocks/img'])
})
