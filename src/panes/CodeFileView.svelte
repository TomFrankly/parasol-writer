<!--
  A code file (the Code Files plugin), in the note's place under the same bar: its text in the
  source editor with its language's colors, saved as you type. A file that isn't UTF-8 text shows as
  any other attachment does (AttachmentView); one over 1 MB opens read-only. Saving keeps the file's
  line endings, byte-order mark and last line (../lib/code/code-file). A change made elsewhere (in
  another app) comes in while nothing typed here is waiting to save.
-->
<script lang="ts" module>
	/** Every open code file's pending save, so a rename or move can write them out first. */
	const savers = new Set<() => Promise<void>>()
	export const saveCodeFiles = (): Promise<unknown> => Promise.all([...savers].map((s) => s()))
</script>

<script lang="ts">
	import { onDestroy, untrack, type Component, type Snippet } from 'svelte'
	import { PageShell } from '@parasolui/views'
	import { TEXT_DEFAULTS } from '@parasolui/ui/writing'
	import type { Attachment, Attachments } from '../lib/workspace/attachments.svelte'
	import { codeExtOf, decodeCode, encodeCode, type CodeText } from '../lib/code/code-file'
	import { codeSettings } from '../plugins/code/settings'
	import { appSettings } from '../lib/app-settings.svelte'
	import AttachmentView from './AttachmentView.svelte'

	let { files, file, bar }: { files: Attachments; file: Attachment | null; bar: Snippet } = $props()

	/** How long after the last key the file is written. */
	const SAVE_AFTER = 400
	const prefs = $derived(codeSettings.current)

	let MarkdownSource = $state<Component<any> | null>(null)
	void import('@parasolui/editor/source').then((m) => (MarkdownSource = m.MarkdownSource))

	/** The file's text (LF) and how it was stored; null while it's read. */
	let code = $state<CodeText | null>(null)
	let refused = $state(false)
	let failed = $state<string | null>(null)
	let language = $state<unknown>(null)
	let text = $state('')
	/** The editor's id: a new file (or a change from elsewhere) makes a new editor. */
	let made = $state(0)
	let extras = $state<readonly unknown[]>([])
	let saveError = $state<string | null>(null)

	/** What's typed and not yet written, and the file's time as we last wrote or read it. */
	let pending: ReturnType<typeof setTimeout> | null = null
	let dirty = false
	let known = 0

	// Read the file when it opens, and again when it changed elsewhere (its time isn't the one we know).
	$effect(() => {
		const f = file
		const at = f?.modified ?? 0
		if (!f) return
		untrack(() => {
			if (code && f.id === openId && (at === known || dirty)) return
			void read(f)
		})
	})
	let openId = ''
	async function read(f: Attachment): Promise<void> {
		if (f.id !== openId) {
			void flush()
			code = null
			refused = false
			failed = null
			language = null
		}
		openId = f.id
		const fs = files.fsOf(f)
		if (!fs) return void (failed = 'This folder needs access first')
		try {
			const bytes = new Uint8Array(await (await fs.readBytes(f.path)).arrayBuffer())
			const got = decodeCode(bytes)
			if (f.id !== openId) return
			if ('refused' in got) return void (refused = true)
			const lang: unknown = language ?? (await import('../lib/code/languages').then((m) => m.codeLanguage(codeExtOf(f.name))))
			if (f.id !== openId) return
			language = lang
			known = f.modified
			code = got
			text = got.text
			made++
		} catch (e) {
			if (f.id === openId) failed = (e as Error).message
		}
	}

	function typed(next: string) {
		text = next
		dirty = true
		if (pending) clearTimeout(pending)
		pending = setTimeout(() => void flush(), SAVE_AFTER)
	}
	/** Writes what's typed now. */
	function flush(): Promise<void> {
		if (pending) clearTimeout(pending)
		pending = null
		const f = file
		const c = code
		if (!dirty || !f || !c || f.id !== openId) return Promise.resolve()
		dirty = false
		const fs = files.fsOf(f)
		if (!fs) return Promise.resolve(void (saveError = 'This folder needs access first'))
		return fs.writeBytes(f.path, new Blob([encodeCode(text, c)], { type: 'text/plain' })).then(
			({ modified }) => {
				known = modified
				saveError = null
			},
			(e: Error) => {
				dirty = true
				saveError = e.message
			},
		)
	}
	onDestroy(() => {
		void flush()
		savers.delete(flush)
	})
	savers.add(flush)
	$effect(() => {
		const away = (): void => void flush()
		addEventListener('pagehide', away)
		return () => removeEventListener('pagehide', away)
	})

	// Line numbers and the minimap, as Settings › Plain Text Mode has them (for every text file).
	const plainPrefs = appSettings.current
	$effect(() => {
		const o = { lineNumbers: plainPrefs.plainLineNumbers, minimap: plainPrefs.plainMinimap }
		let gone = false
		void import('../lib/code/editor-extras').then((m) => m.editorExtras(o)).then((list) => !gone && (extras = list))
		return () => void (gone = true)
	})
	const TEXT = { ...TEXT_DEFAULTS, width: 'full' as const }
</script>

{#if refused}
	<AttachmentView {files} {file} {bar} />
{:else}
	<div class="flex min-h-0 min-w-0 flex-1 flex-col">
		<PageShell focusOnMount={false} toc={false} full title={file?.name ?? ''} titleReadonly titleHidden={!plainPrefs.plainTitle} margins={plainPrefs.plainMargins} text={TEXT} label={file ? file.name : 'Code file'} {bar} subbar={code?.readOnly || saveError ? note : undefined} empty={code && MarkdownSource ? undefined : waiting} data-testid="code-page">
			{#if code && MarkdownSource && language}
				<div data-toc-content class="pw-code">
					{#key `${made} ${prefs.wrap}`}
						<MarkdownSource value={text} {language} extensions={extras} wrap={prefs.wrap} spellcheck={false} readOnly={code.readOnly} label="{file?.name}, code" onchange={typed} data-testid="code-text" />
					{/key}
				</div>
			{/if}
		</PageShell>
	</div>
{/if}

{#snippet waiting()}
	{#if failed}<p class="pw-code-note">Couldn’t open {file?.name}: {failed}</p>{/if}
{/snippet}

{#snippet note()}
	<p class="pw-code-note" data-testid="code-note">
		{#if saveError}Couldn’t save: {saveError}. It’s saved again with the next change.{:else}Read-only: files over 1 MB open for reading.{/if}
	</p>
{/snippet}

<style>
	.pw-code {
		padding-bottom: var(--parasol-space-10);
	}
	.pw-code-note {
		margin: 0;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
</style>
