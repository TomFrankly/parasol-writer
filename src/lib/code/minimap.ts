/**
 * A minimap for Writer's CodeMirror editors: the whole text drawn small in a column at the right,
 * as VS Code's, with the part in view shaded. Click or drag it to scroll there.
 *
 * Writer's editors don't scroll themselves: the page does (the title scrolls away with the text).
 * So the map is kept in view as the page scrolls (moved down the editor's right edge, as `sticky`
 * would, which CodeMirror's own scroller would stop), and it reads and sets the page's scroller.
 */
import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view'
import { EditorView as View } from '@codemirror/view'

/** The map's width, in CSS px. */
const WIDTH = 84
/** The most the map shrinks the text: one px of map for this many px of text. */
const MAX_SCALE = 1 / 8
/** Characters the map's width stands for. */
const COLUMNS = 120

/** The nearest ancestor that scrolls up and down: the page's scroller. */
function scrollerOf(el: HTMLElement): HTMLElement {
	for (let n = el.parentElement; n; n = n.parentElement) {
		const y = getComputedStyle(n).overflowY
		if ((y === 'auto' || y === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n
		if (y === 'auto' || y === 'scroll') return n
	}
	return document.scrollingElement as HTMLElement
}

class Minimap {
	dom: HTMLDivElement
	canvas: HTMLCanvasElement
	shade: HTMLDivElement
	scroller: HTMLElement
	frame = 0
	scale = MAX_SCALE
	dragging = false
	resize: ResizeObserver

	constructor(readonly view: EditorView) {
		this.dom = document.createElement('div')
		this.dom.className = 'pw-minimap'
		this.dom.setAttribute('aria-hidden', 'true')
		this.canvas = document.createElement('canvas')
		this.shade = document.createElement('div')
		this.shade.className = 'pw-minimap-shade'
		this.dom.append(this.canvas, this.shade)
		view.dom.appendChild(this.dom)
		this.scroller = scrollerOf(view.dom)
		this.scroller.addEventListener('scroll', this.onScroll, { passive: true })
		this.dom.addEventListener('pointerdown', this.onDown)
		this.resize = new ResizeObserver(() => this.schedule())
		this.resize.observe(this.scroller)
		this.schedule()
	}

	update(u: ViewUpdate) {
		if (u.docChanged || u.geometryChanged || u.viewportChanged) this.schedule()
	}

	onScroll = () => this.schedule(true)

	schedule(onlyShade = false) {
		if (this.frame) return
		this.frame = requestAnimationFrame(() => {
			this.frame = 0
			if (!onlyShade) this.draw()
			this.place()
		})
	}

	/** How tall the map can be: the scroller's height, less a margin top and bottom. */
	get room() {
		return Math.max(40, this.scroller.clientHeight - 24)
	}

	draw() {
		const view = this.view
		const total = Math.max(1, view.contentHeight)
		this.scale = Math.min(MAX_SCALE, this.room / total)
		const height = Math.ceil(total * this.scale)
		const ratio = window.devicePixelRatio || 1
		this.canvas.width = WIDTH * ratio
		this.canvas.height = height * ratio
		this.canvas.style.width = `${WIDTH}px`
		this.canvas.style.height = `${height}px`
		const ctx = this.canvas.getContext('2d')
		if (!ctx) return
		ctx.scale(ratio, ratio)
		const css = getComputedStyle(view.dom)
		const text = css.color
		const heading = css.getPropertyValue('--parasol-code-syntax-title').trim() || text
		const comment = css.getPropertyValue('--parasol-code-syntax-comment').trim() || text
		const char = WIDTH / COLUMNS
		const wrapAt = Math.max(20, Math.floor(view.contentDOM.clientWidth / Math.max(1, view.defaultCharacterWidth)))
		const lineH = view.defaultLineHeight
		const doc = view.state.doc
		ctx.globalAlpha = 0.55
		for (let i = 1; i <= doc.lines; i++) {
			const line = doc.line(i)
			const block = view.lineBlockAt(line.from)
			const t = line.text.replace(/\t/g, '    ')
			if (!t.trim()) continue
			ctx.fillStyle = /^#{1,6}\s/.test(t) ? heading : /^\s*(\/\/|#|<!--|--|\*|\/\*)/.test(t) ? comment : text
			const rows = Math.max(1, Math.round(block.height / lineH))
			const rowH = (block.height / rows) * this.scale
			const bar = Math.max(1, Math.min(2, rowH * 0.6))
			for (let r = 0; r < rows; r++) {
				const part = t.slice(r * wrapAt, (r + 1) * wrapAt)
				const lead = r === 0 ? part.length - part.trimStart().length : 0
				const len = Math.min(COLUMNS, part.trimEnd().length) - lead
				if (len <= 0) continue
				ctx.fillRect(lead * char, block.top * this.scale + r * rowH, len * char, bar)
			}
		}
	}

	/** The map at the top of the page's view, within the editor; the shade over the part of the text in view. */
	place() {
		const view = this.view
		const box = this.scroller.getBoundingClientRect()
		const editor = view.dom.getBoundingClientRect()
		const mapH = this.canvas.getBoundingClientRect().height
		this.dom.style.transform = `translateY(${Math.max(0, Math.min(box.top + 12 - editor.top, editor.height - mapH))}px)`
		const top = Math.max(0, box.top - view.documentTop)
		const bottom = Math.min(view.contentHeight, box.bottom - view.documentTop)
		const show = bottom > top && view.contentHeight * this.scale > 0
		this.shade.style.display = show ? '' : 'none'
		if (!show) return
		this.shade.style.top = `${top * this.scale}px`
		this.shade.style.height = `${Math.max(6, (bottom - top) * this.scale)}px`
	}

	/** Scrolls the page so the text at a point of the map is in the middle. */
	scrollTo(clientY: number) {
		const y = (clientY - this.canvas.getBoundingClientRect().top) / this.scale
		const box = this.scroller.getBoundingClientRect()
		const to = this.scroller.scrollTop + (this.view.documentTop + y - box.top) - this.scroller.clientHeight / 2
		this.scroller.scrollTo({ top: to })
	}

	onDown = (e: PointerEvent) => {
		if (e.button !== 0) return
		e.preventDefault()
		this.dom.setPointerCapture(e.pointerId)
		this.scrollTo(e.clientY)
		const move = (m: PointerEvent) => this.scrollTo(m.clientY)
		const up = () => {
			this.dom.removeEventListener('pointermove', move)
			this.dom.removeEventListener('pointerup', up)
			this.dom.removeEventListener('pointercancel', up)
		}
		this.dom.addEventListener('pointermove', move)
		this.dom.addEventListener('pointerup', up)
		this.dom.addEventListener('pointercancel', up)
	}

	destroy() {
		cancelAnimationFrame(this.frame)
		this.scroller.removeEventListener('scroll', this.onScroll)
		this.resize.disconnect()
		this.dom.remove()
	}
}

const minimapTheme = View.theme({
	// The map sits beside the text, so the editor keeps nothing that would hold it in place.
	// Room for the map beside the text.
	'.cm-scroller': { paddingInlineEnd: `${WIDTH + 16}px` },
	'.pw-minimap': {
		position: 'absolute',
		top: '0',
		insetInlineEnd: '0',
		zIndex: '1',
		width: `${WIDTH}px`,
		cursor: 'pointer',
		userSelect: 'none',
		touchAction: 'none',
	},
	'.pw-minimap canvas': { display: 'block' },
	'.pw-minimap-shade': {
		position: 'absolute',
		insetInline: '0',
		borderRadius: '2px',
		backgroundColor: 'color-mix(in oklab, var(--foreground) 9%, transparent)',
	},
	'.pw-minimap:hover .pw-minimap-shade': { backgroundColor: 'color-mix(in oklab, var(--foreground) 15%, transparent)' },
})

/** The minimap, as an extension. */
export const minimap = [ViewPlugin.define((view) => new Minimap(view)), minimapTheme]
