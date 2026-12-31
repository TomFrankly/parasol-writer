/**
 * Notes' text: read from Notion, given to Writer as its editor's document, and saved by sending only
 * the pieces that changed (the kit's `@parasolui/editor/notion`).
 *
 * `rev` counts what a text has been, as Writer's own vault does: a save says which one it was made
 * from. When the note changed in Notion meanwhile, the two are joined by Writer's own merge.
 */
import { ELSEWHERE, mergeText } from '../../../src/lib/sync/merge-text'
import { answered, changeFor, holds, keptOf, readNotion, writeNotion, type NotionBlock, type NotionPiece } from '@parasolui/editor/notion'
import { ownText } from '@parasolui/editor/preview-json'
import { openingOf } from '../../../src/lib/blocks/opening'
import type { Cache, KeptText } from './cache'
import { unsigned, type Kept } from './kept'
import { ApiError, type Bodies } from './types'

type Text = {
	/** As Notion last gave it. */
	markdown: string
	pieces: NotionPiece[]
	doc: NotionBlock
	rev: number
	/** Earlier documents Writer may still have, by `rev`. */
	was: Map<number, NotionBlock>
	/** When Notion gave it (ms). */
	at: number
	/** Notion left the end of it out. */
	cut: boolean
}
export type Saved = { rev: number; size: number }

/** The note's editor has footnotes. */
const READ = { footnotes: true }
const EMPTY: NotionBlock = { type: 'doc', content: [] }
/** The addresses of a note's own files are signed for an hour. */
const SIGNED = 50 * 60_000
/** The text without its files' signatures, which are new with every answer, and without the spaces at lines' ends, which Notion drops. */
const steady = (md: string) => md.replace(/(https:\/\/[^\s)"?]+)\?[^\s)"]*(?:X-Amz-|[Ss]ignature=)[^\s)"]*/g, '$1').replace(/[ \t]+$/gm, '').trimEnd()

const wordsOf = (doc: NotionBlock): string => {
	const text = (n: NotionBlock): string => (n.text !== undefined ? ownText(n) : null) ?? (n.content ?? []).map(text).join(n.type === 'paragraph' || n.type === 'heading' ? '' : ' ')
	return (doc.content ?? []).map(text).filter(Boolean).join('\n')
}

/** A file kept in a document as a `data:` address. */
export function fileOf(src: string, name: string): File | null {
	const m = /^data:([^;,]*)((?:;[^;,]*)*?)(;base64)?,(.*)$/s.exec(src)
	if (!m) return null
	const type = m[1] || 'application/octet-stream'
	const raw = m[3] ? atob(m[4]) : decodeURIComponent(m[4])
	return new File([Uint8Array.from(raw, (c) => c.charCodeAt(0))], `${name}.${type.split('/')[1]?.replace(/\+.*$/, '').replace('jpeg', 'jpg') || 'bin'}`, { type })
}

export class NoteTexts {
	#texts = new Map<string, Text>()
	#asking = new Map<string, Promise<Text>>()
	#line = new Map<string, Promise<unknown>>()
	/** What each note starts with, and its words for search, read or kept from an earlier visit. */
	readonly heads = new Map<string, KeptText>()
	/** Files sent already, by the address the document has. */
	#sent = new Map<string, string>()

	constructor(
		private bodies: Bodies,
		private cache: Cache,
		/** A note's text (or what's known of how it starts) is no longer what Writer was given. */
		private changed: (page: string) => void,
		/** A file Writer keeps by an address of its own (`attachment:…`). */
		private file: (src: string) => File | null,
		private tell: (message: string) => void,
	) {}

	async start(): Promise<void> {
		// (Words kept by an earlier build may have a block's address in them.)
		for (const t of await this.cache.texts()) this.heads.set(t.id, /X-Amz-|https?:\/\/\S+\.pdf\b/.test(t.words) ? { ...t, words: wordsOf(readNotion(t.markdown, READ).doc) } : t)
	}
	known = (page: string): boolean => this.#texts.has(page)
	rev = (page: string): number => this.#texts.get(page)?.rev ?? 0
	saving = (page: string): boolean => this.#line.has(page)

	#keep(page: string, t: Text, edited: string | null = this.heads.get(page)?.edited ?? null) {
		const head: KeptText = { id: page, markdown: t.markdown, at: t.at, edited, opening: openingOf(t.doc), words: wordsOf(t.doc) }
		this.heads.set(page, head)
		this.cache.keepText(head)
	}
	#made(markdown: string, at: number, cut: boolean): Text {
		return { markdown, ...readNotion(markdown, READ), rev: 1, was: new Map(), at, cut }
	}
	/** Puts another text in a note's place, as a later `rev`. */
	#next(t: Text, doc: NotionBlock) {
		t.was.set(t.rev, t.doc)
		if (t.was.size > 8) t.was.delete(t.was.keys().next().value!)
		t.rev++
		t.doc = doc
	}

	/** A note made here just now: empty in Notion. */
	made(page: string) {
		this.#texts.set(page, this.#made('', Date.now(), false))
	}
	forget(page: string) {
		this.#texts.delete(page)
		this.heads.delete(page)
		this.cache.dropText(page)
	}

	/** A note's text; one kept from an earlier visit is given at once and checked after. */
	async read(page: string): Promise<{ doc: NotionBlock; rev: number; size: number }> {
		const t = await this.#read(page)
		return { doc: t.doc, rev: t.rev, size: t.markdown.length }
	}
	#read(page: string): Promise<Text> {
		const have = this.#texts.get(page)
		if (have) return Promise.resolve(have)
		const asking = this.#asking.get(page)
		if (asking) return asking
		const kept = this.heads.get(page)
		if (kept) {
			const t = this.#made(kept.markdown, kept.at, false)
			// Whether it's whole isn't known until Notion says.
			this.#texts.set(page, t)
			void this.check(page)
			return Promise.resolve(t)
		}
		const asked = this.bodies
			.read(page)
			.then((got) => {
				const t = this.#made(got.markdown, Date.now(), got.truncated)
				this.#texts.set(page, t)
				this.#keep(page, t)
				if (got.truncated) this.tell('Notion sent only the start of this note, because it’s very long.')
				return t
			})
			.finally(() => this.#asking.delete(page))
		this.#asking.set(page, asked)
		return asked
	}

	/** Reads a note again, and says so if it changed in Notion. */
	check(page: string, edited?: string | null): Promise<void> {
		return this.#inLine(page, async () => {
			const got = await this.bodies.read(page).catch((): null => null)
			if (!got) return
			const t = this.#texts.get(page)
			if (!t) {
				this.#keep(page, this.#made(got.markdown, Date.now(), got.truncated), edited)
				return this.changed(page)
			}
			t.cut = got.truncated
			const same = steady(got.markdown) === steady(t.markdown)
			const old = Date.now() - t.at > SIGNED && got.markdown !== t.markdown
			if (same && !old) t.pieces = answered(t.pieces, got.markdown, READ)
			else {
				const now = readNotion(got.markdown, READ)
				this.#next(t, now.doc)
				t.pieces = now.pieces
			}
			t.markdown = got.markdown
			t.at = Date.now()
			this.#keep(page, t, edited)
			if (!same || old) this.changed(page)
		})
	}

	/** The note a file of Notion's is in. */
	holding = (source: string): string | null => [...this.#texts].find(([, t]) => t.markdown.includes(unsigned(source)))?.[0] ?? null

	/** The address that opens a file now, or null when it isn't in its note any more. */
	async fresh(source: string): Promise<string | null> {
		const page = this.holding(source)
		if (!page) return null
		const { doc } = readNotion((await this.bodies.read(page)).markdown, READ)
		const find = (n: NotionBlock): string | null => {
			const { type, notion } = n as NonNullable<Kept>
			const at = type && notion ? keptOf(type, notion).source : ''
			if (at && unsigned(at) === unsigned(source)) return at
			for (const c of n.content ?? []) {
				const got = find(c)
				if (got) return got
			}
			return null
		}
		return find(doc)
	}

	/** One thing at a time for each note. */
	#inLine<T>(page: string, run: () => Promise<T>): Promise<T> {
		const now = (this.#line.get(page) ?? Promise.resolve()).then(run, run)
		const kept = now.catch(() => {})
		this.#line.set(page, kept)
		void kept.then(() => this.#line.get(page) === kept && this.#line.delete(page))
		return now
	}

	/** Saves a note's text, made from its `base`. */
	save(page: string, body: unknown, base?: number): Promise<Saved> {
		return this.#inLine(page, async () => {
			const t = await this.#read(page)
			const mine = (body ?? EMPTY) as NotionBlock
			let doc = mine
			if (base !== undefined && base !== t.rev && t.was.has(base)) doc = this.#join(t.was.get(base)!, mine, t.doc)
			let joined = doc !== mine
			let putBack = false
			await this.#sendFiles(doc)
			/** Goes on from the text Notion has now, joined with this one if it changed. Says whether it did. */
			const takeIn = (markdown: string): boolean => {
				const changed = steady(markdown) !== steady(t.markdown)
				if (changed) {
					const theirs = readNotion(markdown, READ)
					doc = this.#join(t.doc, doc, theirs.doc)
					joined = true
					t.pieces = theirs.pieces
					// A `rev` of its own: if this save fails now, the next one still knows its page is older than this.
					this.#next(t, theirs.doc)
				} else t.pieces = answered(t.pieces, markdown, READ)
				t.markdown = markdown
				return changed
			}
			for (let tries = 0; ; tries++) {
				const before = writeNotion(doc, t.pieces)
				const now = before.map((p) => ({ ...p, text: this.#named(p.text) }))
				const gone = this.#missing(t, now)
				putBack = gone.length > 0
				now.push(...gone)
				const was = new Set(t.pieces)
				const change = changeFor(t.pieces.map((p) => p.text), now.map((p) => p.text))
				if (!change) {
					t.pieces = now
					break
				}
				const whole = change.type === 'replace_content'
				if (whole) {
					// It names nothing it replaces, so Notion would put it over whatever was added there since.
					const there = await this.bodies.read(page)
					t.cut = there.truncated
					if (takeIn(there.markdown)) continue
				}
				if (whole && t.cut) throw new Error('This note is too long for Notion to send whole, so this change can’t be saved from here.')
				try {
					// The same text not found where it was, a second time: all of it is sent.
					const got = await this.bodies.change(page, tries === 2 && !whole ? { type: 'replace_content', replace_content: { new_str: now.map((p) => p.text).join('\n\n') } } : change)
					for (const w of got.warnings) console.warn('Notion warned about a save:', w)
					t.markdown = got.markdown
					t.at = Date.now()
					// A block nobody touched here came back different (or there's another): Notion's text changed too, elsewhere in the note.
					const back = answered(now, got.markdown, READ)
					const elsewhere = back.length !== now.length || back.some((p, i) => !!before[i] && was.has(before[i]) && steady(p.text) !== steady(before[i].text))
					t.pieces = back
					if (elsewhere) {
						const theirs = readNotion(got.markdown, READ)
						;[doc, t.pieces, joined] = [theirs.doc, theirs.pieces, true]
					}
					break
				} catch (e) {
					if (!(e instanceof ApiError) || e.code !== 'validation_error' || whole || tries >= 2) throw e
					const there = await this.bodies.read(page)
					t.cut = there.truncated
					if (t.cut && tries) throw e
					takeIn(there.markdown)
				}
			}
			this.#next(t, mine)
			const saved = { rev: t.rev, size: t.markdown.length }
			if (joined || putBack) {
				// Writer has what it sent: the joined text comes to it as a change from outside.
				const now = readNotion(t.markdown, READ)
				this.#next(t, putBack ? now.doc : doc)
				if (putBack) t.pieces = now.pieces
				setTimeout(() => this.changed(page))
			}
			this.#keep(page, t)
			return saved
		})
	}
	#join(base: NotionBlock, mine: NotionBlock, theirs: NotionBlock): NotionBlock {
		const m = mergeText({ key: '', seq: 0, base, mine, theirs, mineAt: 1, theirsAt: 0 } as Parameters<typeof mergeText>[0])
		if (m.lost) this.tell(`${ELSEWHERE}: this note changed in Notion in the same place, and what you typed here was kept. Notion’s version is in the page’s history there.`)
		return m.doc as NotionBlock
	}

	/** A subpage left out of the text would be deleted in Notion, with everything in it: it goes back at the end. */
	#missing(t: Text, now: NotionPiece[]): NotionPiece[] {
		const text = now.map((p) => p.text).join('\n\n')
		const gone = holds(t.pieces.map((p) => p.text).join('\n\n')).filter((h) => !text.includes(`"${h.url}"`))
		if (gone.length) this.tell('A page or database inside this note can only be deleted in Notion, so it’s back at the end of the note.')
		return gone.map((h) => ({ text: h.text, keys: [] as string[] }))
	}

	async #sendFiles(doc: NotionBlock): Promise<void> {
		const srcs: { src: string; name: string }[] = []
		const walk = (n: NotionBlock) => {
			const src = n.attrs?.src
			if (typeof src === 'string' && /^(data|attachment|blob):/.test(src) && !this.#sent.has(src)) srcs.push({ src, name: n.type })
			n.content?.forEach(walk)
		}
		walk(doc)
		for (const { src, name } of srcs) {
			const file = this.file(src) ?? fileOf(src, name)
			if (!file) throw new Error('An image or recording in this note couldn’t be read, so it wasn’t sent to Notion.')
			this.#sent.set(src, await this.bodies.upload(file))
		}
	}
	#named(text: string): string {
		if (/(data|attachment|blob):/.test(text)) for (const [src, ref] of this.#sent) text = text.replaceAll(src, ref)
		return text
	}
}
