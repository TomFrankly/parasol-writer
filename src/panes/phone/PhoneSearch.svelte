<!--
  A phone's search: a screen over the lists with the field right above the keyboard, where a
  note's toolbar sits, and the notes found filling the screen above it as you type. From a folder
  or a tag it searches there first, with All Notes one tap away. It stays as it is while a note
  found is open, so Back from that note returns to the same search. In the phone app the field is
  iOS's own (lib/phone/native-cards.ts); a browser gets the page's.
-->
<script lang="ts">
	import { onMount, tick, untrack } from 'svelte'
	import { Button } from '@parasolui/ui/button'
	import { listFade } from '@parasolui/ui/list'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { TAG, blockTree } from '../../lib/blocks/block-tree.svelte'
	import { phoneHome } from '../../lib/phone/capture.svelte'
	import { ago, type Found } from '../../lib/phone/home'
	import { searchBar } from '../../lib/phone/native-cards'
	import { isNativeApp } from '../../lib/native'

	let {
		open = $bindable(false),
		within = null,
		hidden = false,
		onopen,
	}: {
		open?: boolean
		/** The list it was opened from: a folder's id or a tag's list, searched first. */
		within?: string | null
		/** A note found is open over it: it keeps its place, unseen. */
		hidden?: boolean
		onopen: (key: string) => void
	} = $props()

	let query = $state('')
	let everywhere = $state(false)
	let field = $state<HTMLInputElement | null>(null)
	const scope = $derived(within && (within.startsWith(TAG) || blockTree.get(within)?.folder) ? within : null)
	const scopeName = $derived(!scope ? 'All Notes' : scope.startsWith(TAG) ? (blockTree.tags().find((t) => t.id === scope.slice(TAG.length))?.label ?? scope.slice(TAG.length)) : blockTree.get(scope)?.title || 'Untitled')
	/** What the last finished search found; it stays up while the next one runs. */
	let found = $state.raw<{ notes: Found[]; total: number } | null>(null)
	let asked = 0
	$effect(() => {
		const words = query.trim()
		const where = everywhere ? null : scope
		// Out of sight it waits, and looks again when it's back: the note open over it may have changed.
		if (!open || hidden) return
		next = { words, where, mine: ++asked }
		if (words) void look()
		else found = null
	})
	/** One search at a time, and then the latest: typing past "ro" and "roo" never waits for them. */
	let next: { words: string; where: string | null; mine: number } | null = null
	let looking = false
	async function look() {
		if (looking) return
		looking = true
		while (next) {
			const { words, where, mine } = next
			next = null
			if (!words) continue
			const got = await phoneHome.search(words, where).catch((e: unknown): { notes: Found[]; total: number } => {
				console.error('Search: a search failed', e)
				return { notes: [], total: 0 }
			})
			if (mine === asked) found = got
		}
		looking = false
	}
	const now = new Date()

	let was = false
	$effect(() => {
		if (open === was) return
		was = open
		if (!open) return
		query = ''
		everywhere = false
		void tick().then(() => field?.focus())
	})
	// The phone app's bar, up while the search is the screen in front.
	const native = isNativeApp()
	let bar = $state.raw<Awaited<ReturnType<typeof searchBar>>>(null)
	onMount(() => {
		let gone = false
		void searchBar({ change: (text) => (query = text), cancel: () => (open = false) }).then((made) => (gone ? made?.remove() : (bar = made)))
		return () => ((gone = true), bar?.remove())
	})
	const front = $derived(open && !hidden)
	/** Scrolling the notes found puts the keyboard away. */
	function dropsKeyboard(el: HTMLElement) {
		const drop = () => bar?.blur()
		el.addEventListener('touchmove', drop, { passive: true })
		return () => el.removeEventListener('touchmove', drop)
	}
	$effect(() => {
		if (!bar) return
		if (front) bar.show(untrack(() => query))
		else bar.hide()
	})
	// Back from a note found: the field has the keyboard again.
	let wasHidden = false
	$effect(() => {
		if (hidden === wasHidden) return
		wasHidden = hidden
		if (!hidden && open) void tick().then(() => field?.focus())
	})
	const LETTER = /[\p{L}\p{N}]/u
	/** Where `word` next starts a word in `low`, as the search matches it. One that starts none is marked where it is, unless it's a single letter. */
	function wordAt(low: string, word: string, from: number): number {
		for (let at = low.indexOf(word, from); at >= 0; at = low.indexOf(word, at + 1)) if (!at || !LETTER.test(low[at - 1])) return at
		return from || word.length < 2 ? -1 : low.indexOf(word)
	}
	/** The words of the search in a line, marked. */
	function marked(line: string): { text: string; hit: boolean }[] {
		const words = query.toLowerCase().split(/\s+/).filter(Boolean)
		if (!words.length) return [{ text: line, hit: false }]
		const out: { text: string; hit: boolean }[] = []
		const low = line.toLowerCase()
		let i = 0
		while (i < line.length) {
			let next = -1
			let len = 0
			for (const w of words) {
				const at = wordAt(low, w, i)
				if (at >= 0 && (next < 0 || at < next)) (next = at), (len = w.length)
			}
			if (next < 0) break
			if (next > i) out.push({ text: line.slice(i, next), hit: false })
			out.push({ text: line.slice(next, next + len), hit: true })
			i = next + len
		}
		if (i < line.length) out.push({ text: line.slice(i), hit: false })
		return out
	}
</script>

{#if open}
	<section class="pw-search" aria-label="Search" inert={hidden} data-hidden={hidden || undefined} data-testid="phone-search">
		<h1 class="pw-search-title">Search</h1>
		<!-- Scrolling the notes found puts the keyboard away, as iOS's own search does; the bar stays. -->
		<div class="pw-search-found" data-native={native || undefined} {@attach dropsKeyboard} {@attach listFade()}>
			{#if query.trim() && !found}
				<p class="pw-search-count" aria-busy="true"></p>
			{:else if query.trim() && found}
				<p class="pw-search-count" data-testid="search-count">
					{found.total === 1 ? '1 note' : `${found.total.toLocaleString('en-US')} notes`} in {everywhere ? 'All Notes' : scopeName}
					{#if scope && !everywhere}<Button variant="link" size="sm" onclick={() => (everywhere = true)} data-testid="search-everywhere">Search All Notes</Button>{/if}
				</p>
				{#each found.notes as hit (hit.key)}
					<!-- button-ok: a result is the whole tap target, two lines of its own -->
					<button type="button" class="pw-search-row parasol-focus-inset" onclick={() => onopen(hit.key)} data-testid="search-hit">
						<span class="pw-search-name">{#each marked(hit.title) as part, i (i)}{#if part.hit}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}</span>
						<span class="pw-search-line">{ago(hit.when, now)}{#if hit.line}{' · '}{#each marked(hit.line) as part, i (i)}{#if part.hit}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}{/if}</span>
					</button>
				{/each}
			{:else}
				<p class="pw-search-count">Search {scope ? scopeName : 'your notes'} by name or text.</p>
			{/if}
		</div>
		{#if !native}
		<form class="pw-search-bar" role="search" onsubmit={(e) => (e.preventDefault(), field?.blur())}>
			<label class="pw-search-field parasol-focus-within">
				<ParasolIcon name="lucide:search" class="size-4.5" />
				<input bind:this={field} bind:value={query} class="text-ellipsis" type="search" placeholder="Search notes" aria-label="Search notes" enterkeyhint="search" autocapitalize="off" autocorrect="off" spellcheck="false" onkeydown={(e) => e.key === 'Escape' && query && (e.preventDefault(), (query = ''))} data-testid="search-field" />
				{#if query}<Button variant="ghost" size="icon-xs" class="rounded-full" aria-label="Clear search" onpointerdown={(e) => e.preventDefault()} onclick={() => ((query = ''), field?.focus())} data-testid="search-clear"><ParasolIcon name="lucide:x" class="size-4" /></Button>{/if}
			</label>
			<Button variant="ghost" size="sm" onclick={() => (open = false)} data-testid="search-cancel">Cancel</Button>
		</form>
		{/if}
	</section>
{/if}

<style>
	.pw-search {
		position: absolute;
		inset: 0;
		z-index: 30;
		display: flex;
		flex-direction: column;
		min-height: 0;
		padding-top: env(safe-area-inset-top, 0px);
		background: var(--background);
	}
	.pw-search[data-hidden] {
		visibility: hidden;
	}
	.pw-search-title {
		margin: 0;
		padding: var(--parasol-space-4) var(--parasol-space-5) var(--parasol-space-1);
		color: var(--foreground-strong);
		font-size: var(--parasol-type-page-h1);
		font-weight: var(--parasol-font-weight-bold);
	}
	.pw-search-found {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0 var(--parasol-space-2);
	}
	/* The system's bar floats over the end of the notes found. */
	.pw-search-found[data-native] {
		padding-bottom: calc(max(var(--pw-keyboard, 0px), env(safe-area-inset-bottom, 0px)) + var(--parasol-space-16) + var(--parasol-space-4));
	}
	.pw-search-count {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: var(--parasol-space-10);
		margin: 0;
		padding: 0 var(--parasol-space-3);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
	.pw-search-row {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-0-5);
		width: 100%;
		padding: var(--parasol-space-2) var(--parasol-space-3);
		border-radius: var(--parasol-radius-8);
		text-align: left;
	}
	.pw-search-row:active {
		background: var(--parasol-tint-hover);
	}
	.pw-search-name,
	.pw-search-line {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pw-search-name {
		color: var(--foreground-strong);
		font-size: var(--parasol-type-body);
		font-weight: var(--parasol-font-weight-semibold);
	}
	.pw-search-line {
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
	.pw-search mark {
		background: transparent;
		color: var(--foreground-strong);
		font-weight: var(--parasol-font-weight-bold);
	}
	.pw-search-bar {
		display: flex;
		flex: none;
		align-items: center;
		gap: var(--parasol-space-1);
		padding: var(--parasol-space-2) var(--parasol-space-2) var(--parasol-space-2) var(--parasol-space-3);
		border-top: 1px solid var(--border-subtle);
		background: var(--card);
	}
	:global(:root:not([data-keyboard])) .pw-search-bar {
		padding-bottom: calc(env(safe-area-inset-bottom, 0px) + var(--parasol-space-2));
	}
	.pw-search-field {
		display: flex;
		flex: 1;
		align-items: center;
		gap: var(--parasol-space-2);
		min-width: 0;
		height: var(--parasol-space-10);
		padding: 0 var(--parasol-space-2) 0 var(--parasol-space-3);
		border-radius: var(--parasol-radius-full);
		background: var(--muted);
		color: var(--muted-foreground);
	}
	.pw-search-field input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: transparent;
		color: var(--foreground-strong);
		font: inherit;
		font-size: var(--parasol-type-body);
		text-overflow: ellipsis;
	}
	.pw-search-field input::-webkit-search-cancel-button {
		display: none;
	}
</style>
