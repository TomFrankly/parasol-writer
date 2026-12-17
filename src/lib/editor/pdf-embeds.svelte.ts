/**
 * A PDF in a note: dropped or pasted in, it's kept in `attachments/` (pictures.ts) and shown in
 * the note in the browser's own PDF viewer, with Open in Tab. In the file it's the line
 * `![Report.pdf](attachments/Report.pdf)`, which Obsidian also shows as an embedded PDF.
 *
 * `pdfEmbeds` is the block and its Markdown (in the notes' schema, NOTE_MARKDOWN); `pdfViews` draws
 * it in one editor, reading the file through that editor's media paths.
 */
import type { Extension, MarkdownRules } from '@parasolui/editor'
import { Fragment, type Node, type NodeSpec, type Schema } from 'prosemirror-model'
import type { NodeView } from 'prosemirror-view'
import { mount, unmount } from 'svelte'
import PdfEmbed from './PdfEmbed.svelte'

/** A PDF by its address (`attachments/Report.pdf`, `Report.PDF?x`). */
export const isPdf = (src: unknown): src is string => typeof src === 'string' && /\.pdf$/i.test(src.split(/[?#]/)[0])

/** The file's name from its address. */
export function pdfName(src: string): string {
	const last = src.split(/[?#]/)[0].split('/').pop() ?? src
	try {
		return decodeURIComponent(last)
	} catch {
		return last
	}
}

const pdf: NodeSpec = {
	group: 'block',
	atom: true,
	draggable: true,
	selectable: true,
	attrs: { src: { default: '' }, name: { default: '' } },
	parseDOM: [{ tag: 'div[data-pdf]', getAttrs: (dom) => ({ src: (dom as HTMLElement).getAttribute('data-pdf') ?? '', name: (dom as HTMLElement).getAttribute('data-name') ?? '' }) }],
	toDOM: (node) => ['div', { 'data-pdf': node.attrs.src, 'data-name': node.attrs.name }],
}

/** A line that's only a picture whose address is a PDF reads as a PDF block (the kit's media rule reads the line). */
function pdfBlocks(doc: Node): Node {
	const type = doc.type.schema.nodes.pdf
	if (!type) return doc
	let found = false
	doc.descendants((n) => {
		if (n.type.name === 'image' && isPdf(n.attrs.src)) found = true
		return !found && !n.isTextblock
	})
	if (!found) return doc
	const swap = (n: Node): Node => {
		if (n.type.name === 'image' && isPdf(n.attrs.src)) return type.create({ src: n.attrs.src, name: n.attrs.alt || pdfName(n.attrs.src) })
		if (n.isTextblock || n.isLeaf) return n
		const kids: Node[] = []
		n.forEach((k) => kids.push(swap(k)))
		return n.copy(Fragment.from(kids))
	}
	return swap(doc)
}

const markdown: MarkdownRules = {
	prepare: pdfBlocks,
	write: {
		pdf: (node, md) => `![${String(node.attrs.name).replace(/([\\[\]])/g, '\\$1')}](${md.dest(String(node.attrs.src))})`,
	},
}

export const pdfEmbeds: Extension = { name: 'pdf-embeds', nodes: { pdf }, markdown }

/** The block for a dropped PDF, or null (anything else is linked by name). */
export const pdfNode = (file: File, src: string, schema: Schema): Node | null =>
	schema.nodes.pdf && (file.type === 'application/pdf' || isPdf(file.name)) ? schema.nodes.pdf.create({ src, name: file.name }) : null

type Host = {
	/** The file's bytes, by its address in the note (the editor's media paths). */
	blob: (src: string) => Promise<Blob> | null
	/** Opens it in a tab of its own. */
	open: (src: string) => void
}

class PdfView implements NodeView {
	dom: HTMLElement
	private props = $state.raw({ name: '', url: null as string | null, failed: null as string | null })
	private ui: Record<string, unknown>
	private url: string | null = null
	private live = true
	private near: IntersectionObserver | null = null

	constructor(
		private node: Node,
		private host: Host,
	) {
		this.dom = document.createElement('div')
		this.dom.className = 'pw-pdf'
		this.dom.contentEditable = 'false'
		this.dom.dataset.testid = 'pdf-embed'
		const view = this
		const src = String(node.attrs.src)
		this.ui = mount(PdfEmbed, {
			target: this.dom,
			props: {
				get name() {
					return view.props.name
				},
				get url() {
					return view.props.url
				},
				get failed() {
					return view.props.failed
				},
				onopen: () => host.open(src),
			},
		})
		this.props = { name: String(node.attrs.name) || pdfName(src), url: null, failed: null }
		// The browser's viewer is slow to start (a process of its own, every page drawn): it starts
		// only when the block comes within a screen of view, so a note opens and scrolls without
		// waiting on PDFs further down. Its room is kept meanwhile, so nothing below it moves.
		if (typeof IntersectionObserver === 'undefined') this.load()
		else {
			this.near = new IntersectionObserver((seen) => seen.some((e) => e.isIntersecting) && this.start(), { rootMargin: '100% 0px' })
			this.near.observe(this.dom)
		}
	}

	private start(): void {
		this.near?.disconnect()
		this.near = null
		this.load()
	}

	private load(): void {
		const src = String(this.node.attrs.src)
		this.props = { name: String(this.node.attrs.name) || pdfName(src), url: null, failed: null }
		const bytes = this.host.blob(src)
		// Not a file in the folder: only a web address goes in the frame (never `javascript:` or `data:`).
		if (!bytes) return void (this.props = /^https?:\/\//i.test(src) ? { ...this.props, url: src } : { ...this.props, failed: 'This PDF’s address can’t be opened' })
		bytes.then(
			(b): void => {
				if (!this.live) return
				// The bytes come typed by what they really are (showFile, @parasolui/uploads/show): a file named .pdf that
				// isn't one never reaches the frame.
				if (b.type !== 'application/pdf') {
					this.props = { ...this.props, failed: 'This file isn’t a PDF' }
					return
				}
				this.url = URL.createObjectURL(b)
				this.props = { ...this.props, url: this.url }
			},
			(e: Error) => this.live && (this.props = { ...this.props, failed: e.message }),
		)
	}

	update(node: Node) {
		if (node.type !== this.node.type) return false
		if (node.attrs.src !== this.node.attrs.src) return false
		this.node = node
		this.props = { ...this.props, name: String(node.attrs.name) || pdfName(String(node.attrs.src)) }
		return true
	}
	// The bar's button and the viewer are their own: the editor neither takes their events nor redraws for them.
	stopEvent(e: Event) {
		return !(e.type.startsWith('drag') || e.type === 'drop') && (e.target as HTMLElement).closest?.('button, iframe') != null
	}
	ignoreMutation() {
		return true
	}
	destroy() {
		this.live = false
		this.near?.disconnect()
		void unmount(this.ui)
		if (this.url) URL.revokeObjectURL(this.url)
	}
}

/** Draws the PDF blocks of one editor. */
export const pdfViews = (host: Host): Extension => ({
	name: 'pdf-views',
	nodeViews: () => ({ pdf: (node) => new PdfView(node, host) }),
})
