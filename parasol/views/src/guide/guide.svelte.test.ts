// The views README's examples run as written: the quick start draws its rows and views, and the
// database app links both ways, follows an edit to the other side, saves edits and loads a collection late.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/svelte'
import { refInfo } from '@parasolui/views/core'
import { loadAll } from '../load-all'
import QuickStart from './QuickStart.svelte'
import LibraryApp from './LibraryApp.svelte'
import { LateSource, PAGES, hrefOf, loans, withBooks } from './library.svelte'
import CreatureGuide from './CreatureGuide.svelte'
import { creatures, textDoc } from './creatures'
import { openNotes } from './notes.svelte'
import { ALL, openTable, SAVE, SAVE_LEFT, TABLE, type NotesTable } from './own-tables.svelte'

beforeAll(loadAll)
afterEach(() => {
	cleanup()
	vi.unstubAllGlobals()
})

const pageOf = (slug: string) => PAGES.find((p) => p.slug === slug)!
const books = pageOf('books').source
const authors = pageOf('authors').source
const fetchAnswers = (answer: (url: string, init?: RequestInit) => unknown, status = 200) => {
	const calls: { url: string; init?: RequestInit }[] = []
	vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
		calls.push({ url, init })
		return { ok: status < 400, status, json: async () => answer(url, init) }
	})
	return calls
}

describe('the quick start', () => {
	it('draws the rows from JSON and the saved views as tabs', async () => {
		render(QuickStart)
		await waitFor(() => expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument())
		for (const name of ['All books', 'Covers', 'By genre', 'Published']) expect(screen.getAllByText(name).length).toBeGreaterThan(0)
	})
})

describe('the database app', () => {
	it('works out the other side of a link', () => {
		const rows = withBooks([{ id: '1', values: { name: 'A' } }, { id: '2', values: { name: 'B' } }], [{ id: '9', values: { authors: ['author:1'] } }])
		expect(rows.map((r) => r.values.books)).toEqual([['book:9'], []])
		expect(authors.cell('1', 'books').value).toEqual(['book:1', 'book:2'])
	})

	it('names a link and gives the address of its page', () => {
		expect(refInfo('author:2').name).toBe('Mary Shelley')
		expect(refInfo('book:4').name).toBe('Moby-Dick')
		expect(refInfo('author:99').gone).toBe(true)
		expect(hrefOf('author:2')).toBe('#/authors/all-authors/2')
	})

	it('sends an edit to the server, and the other side of a link follows it', async () => {
		const calls = fetchAnswers(() => ({}))
		books.write([{ row: '3', field: 'authors', value: ['author:2', 'author:3'] }])
		expect(authors.cell('3', 'books').value).toEqual(['book:3', 'book:4'])
		await waitFor(() => expect(calls).toHaveLength(1))
		expect(calls[0].url).toBe('/api/books')
		expect(JSON.parse(String(calls[0].init?.body))).toEqual([{ row: '3', field: 'authors', value: ['author:2', 'author:3'] }])
		books.undo()
		expect(authors.cell('3', 'books').value).toEqual(['book:4'])
	})

	it('loads a late collection from its parts, and says when it could not', async () => {
		const part = (url: string) => [{ id: url.slice(-8, -5), values: { name: `Loan ${url.slice(-8, -5)}`, book: 'book:1' } }]
		fetchAnswers(part)
		await loans.load()
		expect(loans.ready).toBe(true)
		expect(loans.source.rows).toEqual(['000', '001'])

		fetchAnswers(() => null, 503)
		const broken = new LateSource([], ['data/x.json'])
		await broken.load()
		expect(broken.ready).toBe(false)
		expect(broken.failed).toContain('503')
	})

	it('lists each collection in the sidebar and shows the one the address names', async () => {
		location.hash = '#/authors'
		render(LibraryApp)
		for (const p of PAGES) expect(screen.getAllByText(p.label).length).toBeGreaterThan(0)
		await waitFor(() => expect(screen.getByText('Herman Melville')).toBeInTheDocument())
	})
})

describe('reference rows', () => {
	it('makes a page from plain text: a paragraph per part, none for no text', () => {
		expect(textDoc('One.\n\nTwo.')).toEqual({ type: 'doc', content: ['One.', 'Two.'].map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) })
		expect(textDoc('  ')).toBeNull()
		expect(creatures.body('3')).toBe(creatures.body('3'))
		expect(creatures.body('5')).toBeNull()
	})

	const pageText = async (props: { stats?: boolean }) => {
		render(CreatureGuide, { props: { ...props, opened: '3' } })
		return waitFor(() => {
			const text = document.querySelector<HTMLElement>('[data-testid="page-editor"] .pm-doc')
			if (!text?.textContent) throw new Error('no page text yet')
			return text
		}, { timeout: 5000 })
	}

	it("shows an entry's description on its page, locked, and keeps Seen editable", async () => {
		const text = await pageText({})
		expect(text.textContent).toContain('It plays in the surf at dawn')
		expect(text.getAttribute('contenteditable')).toBe('false')
		expect(screen.getByTestId('page-prop-name-seen')).toBeInTheDocument()
	})

	it('puts the stats card above the text with pageParts.body', async () => {
		await pageText({ stats: true })
		expect(screen.getByText('Strength')).toBeInTheDocument()
	})
})

describe('rows in your own tables', () => {
	it('keeps property settings in the store and folders in their table', async () => {
		const kept = new Map<string, string>()
		const store = {
			load: async (key: string): Promise<unknown> => JSON.parse(kept.get(key) ?? 'null'),
			save: async (key: string, saved: unknown): Promise<void> => void kept.set(key, JSON.stringify(saved)),
		}
		const folders = { all: [{ id: 'f1', label: 'Home' }], save: (all: { id: string; label: string }[]): void => void (folders.all = JSON.parse(JSON.stringify(all))) }
		const rows = [{ id: '1', values: { title: 'One', folder: 'f1', words: 1200 } }]

		const notes = await openNotes(rows, folders, store)
		notes.updateField('cover', { coverHeight: { size: 300, ratio: 3 } })
		notes.updateField('folder', { options: [{ id: 'f1', label: 'House' }] })
		await waitFor(() => expect(kept.size).toBe(1))
		expect(JSON.parse(kept.get('notes:settings')!).settings).toEqual({ cover: { coverHeight: { size: 300, ratio: 3 } } })

		const again = await openNotes(rows, folders, store)
		expect(again.fields.find((f) => f.id === 'cover')!.coverHeight).toEqual({ size: 300, ratio: 3 })
		expect(again.fields.find((f) => f.id === 'folder')!.options).toEqual([{ id: 'f1', label: 'House' }])
	})

	it('throws when the settings can’t be read, rather than opening with the ones the app ships', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
		const store = { load: () => Promise.reject(new Error('locked')), save: vi.fn() }
		await expect(openNotes([], { all: [], save: () => {} }, store)).rejects.toThrow('locked')
		logged.mockRestore()
	})

	it('a table of the app’s own gets what a closed tab couldn’t save, and never an older note over a newer one', async () => {
		const { DatabaseSync } = await import('node:sqlite')
		const db = new DatabaseSync(':memory:')
		db.exec(TABLE)
		/** The app's worker; `closed`, its tab went before the message arrived. */
		const table = () => {
			const at: NotesTable & { closed: boolean } = {
				closed: false,
				all: async () => db.prepare(ALL).all().map((r) => JSON.parse(r.json as string)),
				save: async (changes, left) => {
					if (at.closed) return new Promise(() => {})
					for (const c of changes) db.prepare(left ? SAVE_LEFT : SAVE).run(c.id, c.value && JSON.stringify(c.value), c.at)
				},
			}
			return at
		}
		await table().save(['a', 'b', 'c'].map((id) => ({ id, value: { id, title: id, page: null as unknown }, at: 1 })), false)
		const titles = async (t: Awaited<ReturnType<typeof openTable>>) => t.notes.map((n) => n.title)

		const first = table()
		const app = await openTable(first)
		app.edit(app.notes[0], { title: 'Last words' })
		app.edit(app.notes[1], { title: 'Older' })
		app.remove(app.notes[2])
		first.closed = true
		window.dispatchEvent(new Event('pagehide'))
		// Another tab saved the second note since.
		await table().save([{ id: 'b', value: { id: 'b', title: 'Newer', page: null }, at: Date.now() + 1000 }], false)

		expect(await titles(await openTable(table()))).toEqual(['Last words', 'Newer'])
		expect(Object.keys(localStorage).filter((k) => k.startsWith('notes:unsaved'))).toHaveLength(0)
	})
})
