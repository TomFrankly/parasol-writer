/**
 * A minimap for Writer's CodeMirror editors: the text drawn tiny in a column at the right, in its
 * syntax colors, as VS Code's, with the part in view shaded. Click or drag it to scroll there.
 *
 * Writer's editors don't scroll themselves: the page does (the title scrolls away with the text).
 * So the map is `position: sticky` in the editor (the page's scroller holds it in view, with no
 * script on each scroll, so it never lags a frame behind), and it reads and sets the page's scroller.
 */
import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view'
import { EditorView as View } from '@codemirror/view'
import { highlightingFor, syntaxTree } from '@codemirror/language'
import { highlightTree, type Highlighter } from '@lezer/highlight'

/** The map's width, in CSS px: one px a column, as VS Code's minimap at its usual size. */
const WIDTH = 100
/** Map px for each line of text (VS Code's: 2). */
const LINE = 2
/** Map px for each column. */
const CHAR = 1
const TAB = 4

/** The nearest ancestor that scrolls up and down: the page's scroller. */
function scrollerOf(el: HTMLElement): HTMLElement {
	for (let n = el.parentElement; n; n = n.parentElement) {
		const y = getComputedStyle(n).overflowY
		if (y === 'auto' || y === 'scroll') return n
	}
	return document.scrollingElement as HTMLElement
}

/**
 * The text itself, drawn tiny in the editor's own colors (its syntax highlighting, read from the
 * classes it gives each token). A long file's map is taller than the window, so the map scrolls
 * with the text, as VS Code's does, and only the part of it on screen is drawn.
 */
class Minimap {
	dom: HTMLDivElement
	canvas: HTMLCanvasElement
	shade: HTMLDivElement
	probe: HTMLSpanElement
	scroller: HTMLElement
	frame = 0
	/** Map px for each px of text. */
	scale = LINE / 20
	/** How far the map itself is scrolled (map px), when it's taller than its room. */
	offset = 0
	drawnAt = -1
	colors = new Map<string, string>()
	resize: ResizeObserver
	highlighter: Highlighter

	constructor(readonly view: EditorView) {
		this.dom = document.createElement('div')
		this.dom.className = 'pw-minimap'
		this.dom.setAttribute('aria-hidden', 'true')
		this.canvas = document.createElement('canvas')
		this.shade = document.createElement('div')
		this.shade.className = 'pw-minimap-shade'
		this.probe = document.createElement('span')
		this.probe.className = 'pw-minimap-probe'
		// The probe sits in the map (inside the editor, so its token classes apply), never in the text's DOM.
		this.dom.append(this.canvas, this.shade, this.probe)
		view.dom.appendChild(this.dom)
		this.highlighter = { style: (tags) => highlightingFor(this.view.state, tags) }
		this.scroller = scrollerOf(view.dom)
		this.scroller.addEventListener('scroll', this.onScroll, { passive: true })
		this.dom.addEventListener('pointerdown', this.onDown)
		this.resize = new ResizeObserver(() => this.schedule())
		this.resize.observe(this.scroller)
		this.schedule()
	}

	update(u: ViewUpdate) {
		// The parser works in the background, so a part drawn before it got there redraws, colored, once it has.
		if (u.docChanged || u.geometryChanged || u.viewportChanged || syntaxTree(u.state) !== syntaxTree(u.startState)) this.schedule()
	}

	onScroll = () => this.schedule(true)

	schedule(onlyShade = false) {
		if (!onlyShade) this.drawnAt = -1
		if (this.frame) return
		this.frame = requestAnimationFrame(() => {
			this.frame = 0
			this.place()
		})
	}

	/** How tall the map can be: the scroller's height, less a margin top and bottom. */
	get room() {
		return Math.max(40, this.scroller.clientHeight - 24)
	}

	/** Where the window is over the text (px from the text's top) and how much of it shows. */
	get window() {
		const box = this.scroller.getBoundingClientRect()
		const top = Math.max(0, box.top - this.view.documentTop)
		return { top, height: Math.max(0, Math.min(this.view.contentHeight, box.bottom - this.view.documentTop) - top) }
	}

	/** A token class's color, read once from a span with that class inside the editor. */
	colorOf(cls: string, fallback: string) {
		let c = this.colors.get(cls)
		if (c === undefined) {
			this.probe.className = `pw-minimap-probe ${cls}`
			c = getComputedStyle(this.probe).color || fallback
			this.colors.set(cls, c)
		}
		return c
	}

	draw(height: number) {
		const view = this.view
		const ratio = window.devicePixelRatio || 1
		if (this.canvas.width !== WIDTH * ratio || this.canvas.height !== Math.ceil(height * ratio)) {
			this.canvas.width = WIDTH * ratio
			this.canvas.height = Math.ceil(height * ratio)
			this.canvas.style.width = `${WIDTH}px`
			this.canvas.style.height = `${height}px`
		}
		const ctx = this.canvas.getContext('2d')
		if (!ctx) return
		ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
		ctx.clearRect(0, 0, WIDTH, height)
		this.colors.clear()
		const text = getComputedStyle(view.contentDOM).color
		// A monospace face sized so each character is CHAR wide.
		ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace'
		const size = (10 * CHAR) / Math.max(1, ctx.measureText('M').width)
		ctx.font = `${size}px ui-monospace, SFMono-Regular, Menlo, monospace`
		ctx.textBaseline = 'top'
		ctx.globalAlpha = 0.8

		const lineH = view.defaultLineHeight
		const wrapAt = Math.max(20, Math.floor(view.contentDOM.clientWidth / Math.max(1, view.defaultCharacterWidth)))
		const fromY = this.offset / this.scale
		const toY = (this.offset + height) / this.scale
		const doc = view.state.doc
		const first = view.lineBlockAtHeight(fromY)
		const last = view.lineBlockAtHeight(Math.min(toY, view.contentHeight - 1))
		// The colored stretches of the part drawn, from the editor's own highlighting.
		const spans: [number, number, string][] = []
		highlightTree(syntaxTree(view.state), this.highlighter, (from, to, cls) => spans.push([from, to, cls]), first.from, last.to)
		let k = 0
		for (let pos = first.from; pos <= last.to && pos <= doc.length; ) {
			const line = doc.lineAt(pos)
			const block = view.lineBlockAt(line.from)
			pos = line.to + 1
			const rows = Math.max(1, Math.round(block.height / lineH))
			const rowH = (block.height / rows) * this.scale
			const y0 = block.top * this.scale - this.offset
			const firstRow = Math.max(0, Math.floor(-y0 / rowH))
			const lastRow = Math.min(rows - 1, Math.ceil((height - y0) / rowH))
			while (k < spans.length && spans[k][1] <= line.from) k++
			let j = k
			let col = 0
			let row = 0
			let run = ''
			let runColor = ''
			let runX = 0
			let runRow = 0
			const flush = () => {
				if (run.trim()) {
					ctx.fillStyle = runColor
					ctx.fillText(run, runX * CHAR, y0 + runRow * rowH)
				}
				run = ''
			}
			const t = line.text
			const end = Math.min(t.length, (lastRow + 1) * wrapAt * 2)
			for (let i = 0; i < end; i++) {
				const at = line.from + i
				while (j < spans.length && spans[j][1] <= at) j++
				const ch = t[i]
				const width = ch === '\t' ? TAB - (col % TAB) : 1
				if (col + width > wrapAt && rows > 1) {
					flush()
					row++
					col = 0
				}
				if (row > lastRow) break
				const color = j < spans.length && spans[j][0] <= at ? this.colorOf(spans[j][2], text) : text
				if (row < firstRow || col >= WIDTH / CHAR || ch === ' ' || ch === '\t') {
					flush()
				} else {
					if (run && (color !== runColor || runRow !== row)) flush()
					if (!run) {
						runColor = color
						runX = col
						runRow = row
					}
					run += ch
				}
				col += width
			}
			flush()
		}
	}

	/** The map at the top of the page's view, within the editor, scrolled with the text when it's taller than its room; the shade over the part of the text in view. */
	place() {
		const view = this.view
		const total = Math.max(1, view.contentHeight)
		this.scale = LINE / Math.max(1, view.defaultLineHeight)
		const full = total * this.scale
		const height = Math.max(1, Math.min(full, this.room))
		const w = this.window
		const travel = Math.max(1, total - w.height)
		this.offset = full > height ? Math.round(Math.min(1, w.top / travel) * (full - height)) : 0
		if (this.drawnAt !== this.offset) {
			this.drawnAt = this.offset
			this.draw(height)
		}
		// Sticky holds it in place. It keeps its height in the editor's column (so it stops at the
		// editor's end), and the text moves up over that room beside it.
		this.dom.style.height = `${height}px`
		view.scrollDOM.style.marginTop = `${-height}px`
		const show = w.height > 0
		this.shade.style.display = show ? '' : 'none'
		if (!show) return
		this.shade.style.top = `${w.top * this.scale - this.offset}px`
		this.shade.style.height = `${Math.max(6, w.height * this.scale)}px`
	}

	/** Scrolls the page so the text at a point of the map is in the middle. */
	scrollTo(clientY: number) {
		const y = (clientY - this.canvas.getBoundingClientRect().top + this.offset) / this.scale
		const box = this.scroller.getBoundingClientRect()
		this.scroller.scrollTo({ top: this.scroller.scrollTop + (this.view.documentTop + y - box.top) - this.scroller.clientHeight / 2 })
	}

	/** A click centers the text there; a drag (from there or from the shade) then moves the shade with the pointer. */
	onDown = (e: PointerEvent) => {
		if (e.button !== 0) return
		e.preventDefault()
		this.dom.setPointerCapture(e.pointerId)
		const shade = this.shade.getBoundingClientRect()
		if (e.clientY < shade.top || e.clientY > shade.bottom) this.scrollTo(e.clientY)
		let y = e.clientY
		const move = (m: PointerEvent) => {
			const w = this.window
			const height = this.canvas.getBoundingClientRect().height
			const track = Math.max(1, height - w.height * this.scale)
			const travel = Math.max(1, this.view.contentHeight - w.height)
			this.scroller.scrollBy({ top: ((m.clientY - y) * travel) / track })
			y = m.clientY
		}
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
		this.view.scrollDOM.style.marginTop = ''
		this.dom.remove()
	}
}

const minimapTheme = View.theme({
	// The map sits beside the text, so the editor keeps nothing that would hold it in place.
	// Room for the map beside the text.
	'.cm-scroller': { paddingInlineEnd: `${WIDTH + 16}px` },
	// First in the editor's column, at its right, held 12px below the page's top as the page scrolls.
	'.pw-minimap': {
		position: 'sticky',
		top: '12px',
		order: '-1',
		alignSelf: 'flex-end',
		flex: 'none',
		zIndex: '1',
		width: `${WIDTH}px`,
		overflow: 'hidden',
		cursor: 'pointer',
		userSelect: 'none',
		touchAction: 'none',
	},
	'.pw-minimap canvas': { display: 'block' },
	'.pw-minimap-probe': { position: 'absolute', visibility: 'hidden', pointerEvents: 'none' },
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
