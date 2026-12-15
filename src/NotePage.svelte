<!--
  The open note: its title (the file's name: typing it renames the file) and its page, the kit's
  PageEditor under a PageShell, as the Notes demo's. In Plain Text Mode the page is the file's whole
  text in the kit's source editor (CodeMirror), front matter and all, saved exactly as typed.
-->
<script lang="ts">
	import { untrack, type Component, type Snippet } from 'svelte'
	import type { Node } from 'prosemirror-model'
	import { HeadingPathBar, PageShell } from '@parasolui/views'
	import PageEditor from '@parasolui/editor/page-editor'
	import type { PageEditorHandle, SectionStep } from '@parasolui/editor'
	import type { Extension, WordCount } from '@parasolui/editor'
	import { EmptyState } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import { writingSetting } from '@parasolui/ui/writing'
	import type { NoteSession } from './lib/editor/note-session.svelte'
	import { noteSchema } from './lib/markdown/schema'

	let {
		session,
		title,
		bar,
		section,
		onsection,
		onready,
		onrename,
		onwords,
		extensions = [],
		paper = false,
		focus = false,
		hemingway = false,
		plain = false,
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
		onwords?: (count: WordCount) => void
		/** The app's editor extensions (keys, plugins), read when the editor is made. */
		extensions?: readonly Extension[]
		paper?: boolean
		focus?: boolean
		hemingway?: boolean
		plain?: boolean
	} = $props()

	// The title as typed; renamed on blur, Enter, or after a pause.
	let draft = $state('')
	let draftFor = ''
	$effect(() => {
		const key = `${session?.uid}:${title}`
		if (key !== draftFor) {
			draftFor = key
			draft = title
		}
	})
	let renameTimer: ReturnType<typeof setTimeout> | null = null
	function titleInput(e: Event & { currentTarget: HTMLTextAreaElement }) {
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

	let MarkdownSource = $state<Component<any> | null>(null)
	$effect(() => {
		if (plain && !MarkdownSource) void import('@parasolui/editor/source').then((m) => (MarkdownSource = m.MarkdownSource))
	})

	/** The editor's hand-over: the page, or null when it's empty. */
	function changed(s: NoteSession, doc: unknown) {
		s.edited((doc as Node | null) ?? noteSchema.node('doc', null, [noteSchema.node('paragraph')]))
	}
	const key = $derived(session ? `${session.uid}:${session.rev}` : '')
	$effect(() => {
		if (!session?.file || plain) untrack(() => onready(null))
	})
</script>

<div class="flex min-h-0 min-w-0 flex-1 flex-col">
	<PageShell
		focusOnMount={false}
		title={draft}
		ontitleinput={titleInput}
		ontitleblur={commitTitle}
		ontitlekeydown={(e) => e.key === 'Enter' && commitTitle()}
		toc={false}
		label={session ? `${title || 'Untitled'} note` : 'Note'}
		empty={session?.file ? undefined : none}
		subbar={session?.state === 'conflict' ? conflict : section.length ? path : undefined}
		{bar}
		{paper}
		{focus}
		data-testid="page"
	>
		{#if session?.file}
			{@const s = session}
			{#if plain}
				<div data-toc-content class="pw-plain">
					{#if MarkdownSource}
						{#key key}
							<MarkdownSource value={untrack(() => s.text)} label="{title || 'Untitled'} note, Markdown" placeholder="Write in Markdown" onchange={(text: string) => s.typed(text)} data-testid="plain-text" />
						{/key}
					{:else}
						<pre class="pw-plain-wait" aria-busy="true">{s.text}</pre>
					{/if}
				</div>
			{:else}
				{#key key}
					<div data-toc-content>
						<PageEditor
							id={String(s.uid)}
							initialDoc={untrack(() => s.file!.doc)}
							label="{title || 'Untitled'} note"
							output="node"
							htmlComments
							footnotes
							find
							{extensions}
							{onwords}
							section={section.length ? section : null}
							onsectiongone={() => onsection([])}
							{onsection}
							hemingway={hemingway ? writingSetting.hemingway : null}
							onchange={(doc) => changed(s, doc)}
							onready={onready}
						/>
					</div>
				{/key}
			{/if}
		{/if}
	</PageShell>
</div>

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
