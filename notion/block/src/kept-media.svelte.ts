/**
 * Notion's YouTube videos, playing in the note. The editor has them as it has anything of Notion's it can't
 * edit: a block kept word for word (notion-text.ts), which is how it goes back. This only draws that block another
 * way, so an edit to the page can't change it.
 */
import type { Extension } from '@parasolui/editor'
import { DOMSerializer, type Node } from 'prosemirror-model'
import type { NodeView } from 'prosemirror-view'
import { mount, unmount } from 'svelte'
import { type Kept, videoOf } from './kept-video'
import { PLAYER, pageOf, type YouTube } from './youtube'
import YouTubeVideo from './YouTubeVideo.svelte'

/** Whether Notion has refused the player: its address isn't approved in this workspace. The browser says so only once one is asked for. */
let blocked = $state(false)
document.addEventListener('securitypolicyviolation', (e) => {
	if (e.effectiveDirective === 'frame-src' && e.blockedURI.startsWith(PLAYER)) blocked = true
})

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
		this.dom.className = 'pw-yt'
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
	update(node: Node) {
		if (node.type !== this.node.type || JSON.stringify(node.attrs.json) !== JSON.stringify(this.node.attrs.json)) return false
		this.node = node
		return true
	}
	stopEvent(e: Event) {
		return !(e.type.startsWith('drag') || e.type === 'drop') && (e.target as HTMLElement).closest?.('button, iframe') != null
	}
	ignoreMutation() {
		return true
	}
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
			// Any other, as the editor draws it.
			return { dom: DOMSerializer.renderSpec(document, node.type.spec.toDOM!(node)).dom as HTMLElement }
		},
	}),
}
