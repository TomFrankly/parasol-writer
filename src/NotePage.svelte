<!--
  The open note: its title (the file's name: typing it renames the file) and its page, the kit's
  PageEditor under a PageShell, as the Notes demo's. In Plain Text Mode the page is the file's whole
  text in the kit's source editor (CodeMirror), front matter and all, saved exactly as typed.
-->
<script lang="ts">
	import { untrack, type Component, type Snippet } from 'svelte'
	import type { Node } from 'prosemirror-model'
	import { HeadingPathBar, PageShell } from '@parasolui/views'
	import { notePictures, savePictures } from './lib/editor/pictures'
	import { attachmentPaste } from './lib/editor/attachment-links'
	import PageEditor from '@parasolui/editor/page-editor'
	import type { PageEditorHandle, SectionStep } from '@parasolui/editor'
	import type { EditorMenuItem, Extension, WordCount } from '@parasolui/editor'
	import { EmptyState } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import { pageDesk, pageText, writingSetting } from '@parasolui/ui/writing'
	import type { NoteSession } from './lib/editor/note-session.svelte'
	import { NOTE_MARKDOWN, noteSchema } from './lib/markdown/schema'
	import { readNote } from './lib/markdown/note-file'
	import type { noteLinks } from './lib/editor/note-links'
	import { pdfViews } from './lib/editor/pdf-embeds.svelte'
	import { audioViews } from './lib/editor/audio-embeds.svelte'
	import { appSettings } from './lib/app-settings.svelte'
	import CrtMode from './lib/crt/CrtMode.svelte'
	import { crtMode } from './lib/crt/crt-settings.svelte'

	let {
		session,
		title,
		bar,
		section,
		onsection,
		onready,
		onrename,
		ontrashfile,
		onwords,
		extensions = [],
		menuItems,
		paper = false,
		ondeskmenu,
		deskRepositioning = $bindable(false),
		focus = false,
		tabBar,
		links,
		hemingway = false,
		plain = false,
		shared = false,
		focusTitle = false,
		ontitlefocused,
		version = null,
	}: {
		session: NoteSession | null
		/** The note's title: its file's name. */
		title: string
		bar: Snippet
		section: SectionStep[]
		onsection: (path: SectionStep[]) => void
		onready: (editor: PageEditorHandle | null) => void
		/** The title was changed (on leaving it, or a pause): rename the file. */
		onrename: (title: string) => void
		/** A picture's Delete: move the file with this id to the Trash; false when it wasn't moved. */
		ontrashfile?: (id: string) => Promise<boolean>
		onwords?: (count: WordCount) => void
		/** The app's editor extensions (keys, plugins), read when the editor is made. */
		extensions?: readonly Extension[]
		/** The app's own items in the page's right-click menu on selected text (Add to Dictionary). */
		menuItems?: (text: string) => EditorMenuItem[]
		paper?: boolean
		/** Paper Mode's desk was right-clicked outside the page, here. */
		ondeskmenu?: (at: { x: number; y: number }) => void
		/** The desk picture's Reposition is open. */
		deskRepositioning?: boolean
		focus?: boolean
		/** The pane's tab bar above the page, which Focus mode slides away with the page's bar. */
		tabBar?: (page: HTMLElement) => HTMLElement | null | undefined
		/** Links between notes (`@`, `[[`) and to attachments, read from the note this page shows. */
		links?: (from: () => string | null) => ReturnType<typeof noteLinks>
		hemingway?: boolean
		plain?: boolean
		/** The note is open in another pane too: this page (or its plain text) follows the session's, so typing there shows here. */
		shared?: boolean
		/** A note just made: its title takes the caret once the note is drawn (Bear's, Notion's). */
		focusTitle?: boolean
		/** The title took it: the host forgets the new note. */
		ontitlefocused?: () => void
		/** An earlier version's text, shown instead of the note: read only (Compare's Preview). */
		version?: string | null
	} = $props()
	// The version as a page, read as the note's own file is (its pictures and links work, from the note's folder).
	const versionDoc = $derived(version == null ? null : readNote(version, noteSchema, session?.lineBreaks).doc)
	let titleEl = $state<HTMLTextAreaElement>()
	$effect(() => {
		if (!focusTitle || !session?.file || !titleEl) return
		const el = titleEl
		// After the frame that draws the note (its pane stops being inert then). A phone's screen is
		// still inert while it turns from home to the note, and takes no focus: tried again each frame
		// until the title has it (for half a second at most).
		let frames = 0
		let frame = requestAnimationFrame(function take() {
			el.focus()
			if (document.activeElement === el || !el.isConnected || ++frames > 30) return ontitlefocused?.()
			frame = requestAnimationFrame(take)
		})
		return () => cancelAnimationFrame(frame)
	})

	// The title as typed; renamed on blur, Enter, or after a pause. A new note's file is "Untitled"
	// (or "Untitled 2"): its title shows empty, with the placeholder, until it's given a name.
	const unnamed = (t: string) => /^Untitled(?: \d+)?$/.test(t)
	let draft = $state('')
	let draftFor: number | undefined
	let typing = false
	$effect(() => {
		const uid = session?.uid
		const t = unnamed(title) ? '' : title
		// Another note, or a rename from elsewhere (an undo): the field follows, unless it's being typed in.
		if (uid !== draftFor || !typing) {
			draftFor = uid
			draft = t
		}
	})
	let renameTimer: ReturnType<typeof setTimeout> | null = null
	function titleInput(e: Event & { currentTarget: HTMLTextAreaElement }) {
		typing = true
		draft = e.currentTarget.value
		if (renameTimer) clearTimeout(renameTimer)
		renameTimer = setTimeout(commitTitle, 1500)
	}
	function commitTitle() {
		if (renameTimer) clearTimeout(renameTimer)
		renameTimer = null
		const t = draft.trim()
		if (t && t !== title) onrename(t)
	}
	function titleBlur() {
		typing = false
		commitTitle()
	}

	// Plain Text Mode's editor is its own chunk. It's loaded once the app is idle (and its
	// monospace font with it), so the first switch draws it at once, with its own line height,
	// instead of the page's styles showing first and then jumping.
	// Pictures pasted or dropped in are saved beside the note (lib/editor/pictures).
	const pictures = notePictures(() => session, (id) => ontrashfile?.(id) ?? Promise.resolve(false))
	// …and so are pictures that come in as data (pasted HTML, a note that held them).
	const saving = savePictures(pictures.uploads)
	// A PDF in the note: read as its pictures are, and Open in Tab opens it as a link to it would.
	const pdfs = pdfViews({ blob: (src) => pictures.mediaPaths.blob?.(src) ?? null, open: (src) => linked?.linkOpener.open(src, { newTab: true }) })
	// An attachment copied with Copy Link (the notes list) and pasted here is linked from this note.
	const pasting = attachmentPaste(() => session)
	/** Recordings play in the note, and a new one is kept with its pictures. */
	const audios = audioViews({ blob: (src) => pictures.mediaPaths.blob?.(src) ?? null, save: (file) => pictures.uploads.upload(file, file.type) })
	const allExtensions = $derived([...extensions, ...NOTE_MARKDOWN, pdfs, audios, saving, pasting])
	// Notes `@` and `[[` find, and where a link to a note or a file opens.
	const linked = untrack(() => links?.(() => session?.id ?? null))
	const services = { ...pictures, ...(linked && { mentions: linked.mentions }) }

	let MarkdownSource = $state<Component<any> | null>(null)
	const loadSource = () => {
		if (!MarkdownSource) void import('@parasolui/editor/source').then((m) => (MarkdownSource ??= m.MarkdownSource))
		void document.fonts?.load('1em ui-monospace, monospace').catch(() => {})
	}
	$effect(() => {
		if (plain) loadSource()
	})
	// Plain Text Mode's own settings (Settings › Writing Modes › Plain Text Mode): line numbers and
	// the minimap are CodeMirror extensions, loaded with the editor; full width is the column's.
	const prefs = appSettings.current
	let plainExtras = $state<readonly unknown[]>([])
	$effect(() => {
		const o = { lineNumbers: prefs.plainLineNumbers, minimap: prefs.plainMinimap }
		if (!plain) return
		let gone = false
		void import('./lib/code/editor-extras').then((m) => m.editorExtras(o)).then((list) => !gone && (plainExtras = list))
		return () => void (gone = true)
	})
	/** The note's text settings, at the pane's full width in Plain Text Mode when that's set. */
	const textOf = (id: string) => {
		const t = pageText.text(id)
		return plain && prefs.plainFullWidth ? { ...t, width: 'full' as const } : t
	}
	$effect(() => {
		const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 1500))
		const cancel = window.cancelIdleCallback ?? window.clearTimeout
		const h = idle(loadSource)
		return () => cancel(h)
	})

	/** The editor's hand-over: the page, or null when it's empty. */
	function changed(s: NoteSession, doc: unknown, rev: number): void {
		// An editor made for an older page (the note was read again from disk) closing with typing in it:
		// held as a conflict, never laid over the newer text.
		if (s.rev !== rev) return void s.late((doc as Node | null) ?? noteSchema.node('doc', null, [noteSchema.node('paragraph')]))
		s.edited((doc as Node | null) ?? noteSchema.node('doc', null, [noteSchema.node('paragraph')]))
	}
	// Shared, the page follows the session's (PageEditor's `doc`); alone, it's read once (`initialDoc`).
	// The editor is made again when that changes, from the page as it is now, edits included.
	/** A right-click on Paper Mode's desk, outside the sheet, opens the desk's menu. */
	function deskMenu(e: MouseEvent) {
		const t = e.target instanceof Element ? e.target : null
		if (!paper || !ondeskmenu || !t?.closest('[data-parasol-paper], .dv-desk') || t.closest('[data-parasol-paper-sheet]')) return
		e.preventDefault()
		ondeskmenu({ x: e.clientX, y: e.clientY })
	}
	let pane = $state<HTMLElement>()
	/** This pane's editor. */
	let here: PageEditorHandle | null = null
	const key = $derived(session ? `${session.uid}:${session.rev}:${shared}` : '')
	// Plain Text Mode always follows the session's text (the other panes' typing merges in), so a
	// second pane opening the note doesn't make it again: only another version (an undo, a reload).
	const plainKey = $derived(session ? `${session.uid}:${session.rev}` : '')
	$effect(() => {
		if (!session?.file || plain || versionDoc) untrack(() => onready(null))
	})
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (the desk's right-click menu: the page's own menus are its blocks') -->
<div bind:this={pane} class="flex min-h-0 min-w-0 flex-1 flex-col" oncontextmenu={deskMenu}>
	<PageShell
		focusOnMount={false}
		title={versionDoc ? draft || title : draft}
		titleReadonly={!!versionDoc}
		bind:titleEl
		ontitleinput={titleInput}
		ontitleblur={titleBlur}
		ontitlekeydown={(e) => e.key === 'Enter' && commitTitle()}
		toc={!plain}
		full
		label={session ? `${title || 'Untitled'} note` : 'Note'}
		empty={session?.file ? undefined : none}
		subbar={session?.state === 'conflict' ? conflict : section.length ? path : undefined}
		{bar}
		text={session ? textOf(session.id) : undefined}
		titleHidden={plain && !prefs.plainTitle}
		margins={!plain || prefs.plainMargins}
		paper={paper && !crtMode.on(session?.id)}
		bind:deskRepositioning
		desk={session ? pageDesk.desk(session.id) : undefined}
		{focus}
		focusLead={tabBar}
		data-testid="page"
	>
		{#if session?.file && versionDoc}
			{#key versionDoc}
				<div data-toc-content data-testid="version-preview">
					<PageEditor id="{session.uid}-version" initialDoc={versionDoc} readOnly label="{title || 'Untitled'} note, earlier version" output="node" htmlComments footnotes find extensions={allExtensions} tableTools {services} linkOpener={linked?.linkOpener} onchange={() => {}} />
				</div>
			{/key}
		{:else if session?.file}
			{@const s = session}
			{#if plain}
				<div data-toc-content class="pw-plain">
					{#if MarkdownSource}
						{#key plainKey}
							<MarkdownSource value={s.markdown} {shared} extensions={plainExtras} label="{title || 'Untitled'} note, Markdown" placeholder="Write in Markdown" onchange={(text: string) => s.typed(text)} data-testid="plain-text" />
						{/key}
					{:else}
						<pre class="pw-plain-wait" aria-busy="true">{s.markdown}</pre>
					{/if}
				</div>
			{:else}
				{#key key}
					{@const rev = untrack(() => s.rev)}
					<!-- Shared with another pane: leaving this editor hands its typing over at once, so the other pane starts from it. -->
					<div data-toc-content onfocusout={(e) => shared && !e.currentTarget.contains(e.relatedTarget as globalThis.Node | null) && here?.flush()}>
						<PageEditor
							id={String(s.uid)}
							doc={shared ? s.page : undefined}
							initialDoc={shared ? undefined : untrack(() => s.page ?? s.file!.doc)}
							label="{title || 'Untitled'} note"
							output="node"
							htmlComments
							footnotes
							find
							extensions={allExtensions}
							{menuItems}
							tableTools
							pictureBar
							{services}
							linkOpener={linked?.linkOpener}
							{onwords}
							section={section.length ? section : null}
							onsectiongone={() => onsection([])}
							{onsection}
							hemingway={hemingway ? writingSetting.hemingway : null}
							onchange={(doc) => changed(s, doc, rev)}
							onready={(h) => ((here = h), onready(h))}
						/>
					</div>
				{/key}
			{/if}
		{/if}
	</PageShell>
</div>
<CrtMode id={session?.file ? session.id : null} host={pane} />

{#snippet path()}
	<HeadingPathBar title={title || 'Untitled'} path={section} onnavigate={(depth) => onsection(section.slice(0, depth))} />
{/snippet}

{#snippet conflict()}
	<div class="pw-conflict" role="alert" data-testid="conflict">
		<span>This note changed in another app while you were editing it.</span>
		<Button size="sm" variant="outline" onclick={() => void session?.useTheirs()} data-testid="conflict-theirs">Use Theirs</Button>
		<Button size="sm" onclick={() => void session?.keepMine()} data-testid="conflict-mine">Keep Mine</Button>
	</div>
{/snippet}

{#snippet none()}
	<EmptyState icon="lucide:file-text" title="No note selected" />
{/snippet}

<style>
	.pw-plain-wait {
		margin: 0;
		font-family: var(--parasol-font-mono, ui-monospace, monospace);
		font-size: calc(var(--parasol-type-page-body) * var(--parasol-editor-scale, 1) * 0.9);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		color: var(--foreground);
	}
	.pw-conflict {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--parasol-space-2);
		padding: var(--parasol-space-2) var(--parasol-inset);
		background: var(--parasol-hue-amber-tint);
		color: var(--parasol-hue-amber-text);
		font-size: var(--parasol-type-caption);
	}
	.pw-conflict > span {
		flex: 1 1 auto;
	}
</style>
