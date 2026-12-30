/**
 * Notion's YouTube videos, playing in the note, and its PDFs, as a card that opens the file. The editor has them as it has anything of Notion's it can't
 * edit: a block kept word for word (the kit's `@parasolui/editor/notion`), which is how it goes back. This only draws that block another
 * way, so an edit to the page can't change it.
 */
import type { Extension } from '@parasolui/editor'
import { DOMSerializer, type Node } from 'prosemirror-model'
import type { NodeView } from 'prosemirror-view'
import { mount, unmount } from 'svelte'
import { toaster } from '../../../src/toaster'
import { connection, outside } from './connection'
import EmbedBar from '../../../src/lib/editor/EmbedBar.svelte'
import { pdfName } from '../../../src/lib/editor/pdf-embeds.svelte'
import { type Kept, opens, pdfOf, videoOf } from './kept'
import { PLAYER, pageOf, type YouTube } from './youtube'
import { open } from './swaps/vault'
import type { ApiError } from './types'
import YouTubeVideo from './YouTubeVideo.svelte'

/** Whether Notion has refused the player: its address isn't approved in this workspace. The browser says so only once one is asked for. */
let blocked = $state(false)
document.addEventListener('securitypolicyviolation', (e) => {
	if (e.effectiveDirective === 'frame-src' && e.blockedURI.startsWith(PLAYER)) blocked = true
})

const same = (a: Node, b: Node): boolean => a.type === b.type && JSON.stringify(a.attrs.json) === JSON.stringify(b.attrs.json)
/** The buttons and the player are their own: the editor doesn't take their events. */
const own = (e: Event): boolean => !(e.type.startsWith('drag') || e.type === 'drop') && (e.target as HTMLElement).closest?.('button, iframe') != null

/**
 * Opens a file of Notion's in a tab, with a new address when the block's has run out. Notion opens only the addresses
 * the block was given (notion/src/index.ts), so when it won't, or the file has gone, the note opens in Notion.
 */
async function openFile(source: string): Promise<void> {
	const texts = open.vault?.texts
	try {
		const at = opens(source) ? source : ((await texts?.fresh(source)) ?? null)
		if (outside) return void window.open(at ?? source, '_blank', 'noopener')
		if (at) {
			const { openUrl } = await import('./sdk')
			const no = await openUrl(at).then((): null => null, (e: ApiError) => e)
			if (!no || no.code === 'user_decline' || no.code === 'pending_navigation') return
		}
		const page = texts?.holding(source)
		if (!page) throw new Error('It isn’t in this note any more.')
		// Notion may open the note where Writer is, so what's typed is sent first.
		const { blockTree } = await import('../../../src/lib/blocks/block-tree.svelte')
		await blockTree.saveTyped()
		await (await connection).rows.open(page)
	} catch (e) {
		toaster.error(`The file couldn’t be opened. ${(e as Error).message}`)
	}
}

function pdfView(node: Node, { source, caption }: { source: string; caption: string }): NodeView {
	const dom = document.createElement('div')
	dom.className = 'pw-embed'
	dom.contentEditable = 'false'
	dom.dataset.testid = 'pdf-card'
	const ui = mount(EmbedBar, { target: dom, props: { icon: 'lucide:file-text', name: caption || pdfName(source) || 'PDF', open: 'Open', onopen: () => void openFile(source), testid: 'pdf-card-open' } })
	return { dom, update: (now) => same(now, node), stopEvent: own, ignoreMutation: () => true, destroy: () => void unmount(ui) }
}

class VideoView implements NodeView {
	dom = document.createElement('div')
	#near = $state(false)
	/** CRT Mode is on: its glass goes over the page. */
	#still = $state(false)
	#ui: Record<string, unknown>
	#seen: IntersectionObserver
	#crt = new MutationObserver(() => this.#look())

	constructor(
		private node: Node,
		{ video, caption }: { video: YouTube; caption: string },
	) {
		this.dom.className = 'pw-embed'
		this.dom.contentEditable = 'false'
		this.dom.dataset.testid = 'youtube'
		const view = this
		this.#ui = mount(YouTubeVideo, {
			target: this.dom,
			props: {
				video,
				caption,
				get near() {
					return view.#near
				},
				get still() {
					return view.#still
				},
				get blocked() {
					return blocked
				},
				onopen: () => void window.open(pageOf(video), '_blank', 'noopener'),
			},
		})
		// The player is a page of its own, so it loads once the block is within a screen of view.
		this.#seen = new IntersectionObserver(
			(seen) => {
				if (!seen.some((e) => e.isIntersecting)) return
				this.#seen.disconnect()
				const page = this.dom.closest('.dv-page')
				if (page) this.#crt.observe(page, { attributeFilter: ['data-crt'] })
				this.#look()
				this.#near = true
			},
			{ rootMargin: '100% 0px' },
		)
		this.#seen.observe(this.dom)
	}
	#look() {
		this.#still = !!this.dom.closest('[data-crt]')
	}
	update = (node: Node) => same(node, this.node)
	stopEvent = own
	ignoreMutation = () => true
	destroy() {
		this.#seen.disconnect()
		this.#crt.disconnect()
		void unmount(this.#ui)
	}
}

export const keptMedia: Extension = {
	name: 'kept-media',
	nodeViews: () => ({
		unsupported_block: (node) => {
			const video = videoOf(node.attrs.json as Kept)
			if (video) return new VideoView(node, video)
			const pdf = pdfOf(node.attrs.json as Kept)
			if (pdf) return pdfView(node, pdf)
			// Any other, as the editor draws it.
			return { dom: DOMSerializer.renderSpec(document, node.type.spec.toDOM!(node)).dom as HTMLElement }
		},
	}),
}
