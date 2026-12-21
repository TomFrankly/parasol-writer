/**
 * Audio in a note: a recording made here (lib/recorder) or an audio file dropped in. It's kept
 * with the note's other files and played in the note. In a Markdown file it's the line
 * `![Recording.m4a](attachments/Recording.m4a)`, which Obsidian also plays.
 *
 * `audioEmbeds` is the block and its Markdown; `audioViews` draws it in one editor, keeps that
 * editor's files, and adds Audio recording to the `/` menu.
 */
import type { Extension, MarkdownRules } from '@parasolui/editor'
import { Fragment, type Node, type NodeSpec, type Schema } from 'prosemirror-model'
import { Plugin } from 'prosemirror-state'
import type { EditorView, NodeView } from 'prosemirror-view'
import { mount, unmount } from 'svelte'
import AudioEmbed from './AudioEmbed.svelte'
import { afterLaunch } from '../launch'
import { recorder, type RecordingTarget } from '../recorder/recorder.svelte'

/** Audio by its address (`attachments/Recording.m4a`). A `.webm` or `.mp4` is a video unless named as audio. */
export const isAudio = (src: unknown): src is string => typeof src === 'string' && /\.(m4a|m4b|mp3|wav|ogg|oga|opus|flac|weba|aac)$/i.test(src.split(/[?#]/)[0])

function nameOf(src: string): string {
	const last = src.split(/[?#]/)[0].split('/').pop() ?? src
	try {
		return decodeURIComponent(last)
	} catch {
		return last
	}
}

const audio: NodeSpec = {
	group: 'block',
	atom: true,
	draggable: true,
	selectable: true,
	attrs: { src: { default: '' }, name: { default: '' } },
	parseDOM: [{ tag: 'div[data-audio]', getAttrs: (dom) => ({ src: (dom as HTMLElement).getAttribute('data-audio') ?? '', name: (dom as HTMLElement).getAttribute('data-name') ?? '' }) }],
	toDOM: (node) => ['div', { 'data-audio': node.attrs.src, 'data-name': node.attrs.name }],
}

/** A line that's only a picture whose address is an audio file reads as an audio block. */
function audioBlocks(doc: Node): Node {
	const type = doc.type.schema.nodes.audio
	if (!type) return doc
	let found = false
	doc.descendants((n) => {
		if (n.type.name === 'image' && isAudio(n.attrs.src)) found = true
		return !found && !n.isTextblock
	})
	if (!found) return doc
	const swap = (n: Node): Node => {
		if (n.type.name === 'image' && isAudio(n.attrs.src)) return type.create({ src: n.attrs.src, name: n.attrs.alt || nameOf(n.attrs.src) })
		if (n.isTextblock || n.isLeaf) return n
		const kids: Node[] = []
		n.forEach((k) => kids.push(swap(k)))
		return n.copy(Fragment.from(kids))
	}
	return swap(doc)
}

const markdown: MarkdownRules = {
	prepare: audioBlocks,
	write: {
		audio: (node, md) => `![${String(node.attrs.name).replace(/([\\[\]])/g, '\\$1')}](${md.dest(String(node.attrs.src))})`,
	},
}

export const audioEmbeds: Extension = { name: 'audio-embeds', nodes: { audio }, markdown }

/** The block for a dropped audio file, or null. */
export const audioNode = (file: File, src: string, schema: Schema): Node | null =>
	schema.nodes.audio && (/^audio\//.test(file.type) || isAudio(file.name)) ? schema.nodes.audio.create({ src, name: file.name }) : null

type Host = {
	/** The file's bytes, by its address in the note. */
	blob: (src: string) => Promise<Blob> | null
	/** Keeps a new recording with the note, and resolves to its address. Without it the editor can't record. */
	save?: (file: File) => Promise<string>
}

class AudioView implements NodeView {
	dom: HTMLElement
	private props = $state.raw({ name: '', url: null as string | null, failed: null as string | null })
	private ui: Record<string, unknown>
	private url: string | null = null
	private live = true

	constructor(
		private node: Node,
		private host: Host,
	) {
		this.dom = document.createElement('div')
		this.dom.className = 'pw-audio'
		this.dom.contentEditable = 'false'
		this.dom.dataset.testid = 'audio-embed'
		const view = this
		this.ui = mount(AudioEmbed, {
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
			},
		})
		this.load()
	}

	private load(): void {
		const src = String(this.node.attrs.src)
		this.props = { name: String(this.node.attrs.name) || nameOf(src), url: null, failed: null }
		const bytes = this.host.blob(src)
		// Not a file the note keeps: only a web address is played.
		if (!bytes) return void (this.props = /^https?:\/\//i.test(src) ? { ...this.props, url: src } : { ...this.props, failed: 'This recording’s address can’t be opened' })
		bytes.then(
			async (b): Promise<void> => {
				// The phone app's first screen is painted before its players are made (launch.ts).
				await afterLaunch()
				if (!this.live) return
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
		this.props = { ...this.props, name: String(node.attrs.name) || nameOf(String(node.attrs.src)) }
		return true
	}
	// The player is its own: the editor neither takes its events nor redraws for them.
	stopEvent(e: Event) {
		return !(e.type.startsWith('drag') || e.type === 'drop') && (e.target as HTMLElement).closest?.('audio, button') != null
	}
	ignoreMutation() {
		return true
	}
	destroy() {
		this.live = false
		void unmount(this.ui)
		if (this.url) URL.revokeObjectURL(this.url)
	}
}

/** The editor that last had the caret and can keep a recording: where the keyboard bar's Record goes. */
let last: { view: EditorView; save: (file: File) => Promise<string> } | null = null

/** Where a recording goes in `view`: after the caret's block, or in its place when that's an empty line. */
function target(view: EditorView, save: (file: File) => Promise<string>): RecordingTarget {
	const find = (src: string) => {
		let at = -1
		view.state.doc.descendants((n, pos) => {
			if (at < 0 && n.type.name === 'audio' && n.attrs.src === src) at = pos + n.nodeSize
			return at < 0
		})
		return at
	}
	return {
		save,
		insert(src, name) {
			if (view.isDestroyed) return
			const { schema, selection, tr } = view.state
			const node = schema.nodes.audio.create({ src, name })
			const from = selection.$from
			if (from.depth === 0) tr.insert(selection.to, node)
			else if (from.depth === 1 && from.parent.isTextblock && from.parent.content.size === 0) {
				// An empty line gives its place to the recording; the page keeps a line to type on after it.
				const last = from.after(1) === tr.doc.content.size
				tr.replaceWith(from.before(1), from.after(1), last && schema.nodes.paragraph ? [node, schema.nodes.paragraph.create()] : node)
			}
			else tr.insert(from.after(1), node)
			view.dispatch(tr.scrollIntoView())
		},
		transcript(src, parts) {
			if (view.isDestroyed || !parts.length) return
			const at = find(src)
			const paragraph = view.state.schema.nodes.paragraph
			if (at < 0 || !paragraph) return
			view.dispatch(view.state.tr.insert(at, parts.map((text) => paragraph.create(null, view.state.schema.text(text)))))
		},
	}
}

/** Starts a recording into the editor that last had the caret. False when there is none. */
export function recordHere(): boolean {
	if (!last || last.view.isDestroyed || !last.view.editable) return false
	void recorder.begin(target(last.view, last.save))
	return true
}

/** Whether Record has somewhere to go. */
export const canRecordHere = () => !!last && !last.view.isDestroyed && last.view.editable

/** Draws the audio blocks of one editor and, given `save`, lets it record. */
export const audioViews = (host: Host): Extension => ({
	name: 'audio-views',
	nodeViews: () => ({ audio: (node) => new AudioView(node, host) }),
	plugins: () => {
		const save = host.save
		if (!save) return []
		return [
			new Plugin({
				view(view) {
					const focus = () => (last = { view, save })
					view.dom.addEventListener('focus', focus)
					if (view.hasFocus()) focus()
					return {
						destroy() {
							view.dom.removeEventListener('focus', focus)
							if (last?.view === view) last = null
						},
					}
				},
			}),
		]
	},
	slashItems: () =>
		host.save && recorder.available
			? [
					{
						id: 'audio-recording',
						label: 'Audio recording',
						hint: 'Record from the microphone',
						words: 'audio record recording voice memo microphone dictate',
						group: 'Media',
						icon: 'lucide:mic',
						run: (_state, dispatch, view) => {
							if (dispatch && view) void recorder.begin(target(view, host.save!))
							return true
						},
					},
				]
			: [],
})
