<!--
  A Block Tree's open page, in the kit's page shell (PageShell): a bar with the page's path
  (Breadcrumbs) and its ⋯ menu; then its cover, icon and title (changed in place), and its text in
  the kit's PageEditor, where the pages inside it are page blocks (`/page` makes one; the tree is the
  pages service). `@` and `[[` find other pages, notes and rows (page-links.ts); a chip opens its page.
-->
<script lang="ts">
	import { contentsRow, modeRows, pageMenu, textRows } from '../../lib/phone/page-card.svelte'
	import { untrack, type Snippet } from 'svelte'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { TableOfContentsMenu } from '@parasolui/ui/table-of-contents'
	import { Breadcrumbs, EmptyState, SidebarToggle, shellTooltip, type ShellTip } from '@parasolui/ui/desktop'
	import { iconSources } from '@parasolui/ui/icon-value'
	import PageEditor from '@parasolui/editor/page-editor'
	import { PageShell } from '@parasolui/views'
	import { FocusExitButton, TextMenu, pageDesk, writingModes, writingSetting } from '@parasolui/ui/writing'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import { databaseBlocks } from '@parasolui/views/embed'
	import { databaseHost } from '../../lib/blocks/db-host'
	import { pageDeskUi } from '../../lib/blocks/desk.svelte'
	import { pageAudio, rowEditors, spellCheck, textItems } from '../../lib/blocks/page-editing'

	let {
		onadd,
		id = null,
		as = 'page',
		active = true,
		toggle = true,
		onside,
		tip,
		modes,
		lead,
	}: {
		/** Add a Page when there's none (every page in the trash). */
		onadd?: () => void
		/** The page to show; the open page when left out. */
		id?: string | null
		/** Where it shows: the main area, or a peek beside it (side) or over it (center). */
		as?: 'page' | 'side' | 'center'
		/** The active tab group's page (where `@` looks, and what gets focus); one of a split's other groups when false. */
		active?: boolean
		/** Shows the sidebar's button in the page's bar (the tab bar has it when it shows). */
		toggle?: boolean
		/** Shows the side pane's button at the end of the bar (while the pane is shut). */
		onside?: () => void
		/** A command's tooltip (its name and keys), for the bar's buttons. */
		tip?: (command: string) => ShellTip
		/** The writing modes' rows for the page's ⋯ menu (the app's: Hemingway, Paper, Focus, Full Screen), for the page given. */
		modes?: Snippet<[string]>
		/** After the sidebar's button in the bar. */
		lead?: Snippet
	} = $props()
	const sideTip = $derived(tip?.('view.side'))

	/** This editor's name: an edit from another one showing the same page (a split, a peek) loads the page again here. */
	const me = crypto.randomUUID()
	let outside = $state(0)
	$effect(() => {
		const e = node ? blockTree.edits[node.id] : undefined
		if (e && e.by !== me) untrack(() => outside++)
	})

	const node = $derived(id ? (blockTree.tree.get(id) ?? null) : blockTree.page)
	const peeked = $derived(as !== 'page')
	const otherPeek = $derived(as === 'side' ? 'center' : 'side')
	/** Paper Mode, for the page itself: a peek is a quick look, so it stays plain. */
	const paper = $derived(!peeked && !!node && writingModes.on(node.id, 'paper'))
	/** A right-click on Paper Mode's desk, outside the sheet, opens the desk's menu (the app's). */
	function deskMenu(e: MouseEvent) {
		const t = e.target as HTMLElement | null
		if (!paper || !node || !t?.closest('[data-parasol-paper], .dv-desk') || t.closest('[data-parasol-paper-sheet]')) return
		e.preventDefault()
		pageDeskUi.menu = { id: node.id, x: e.clientX, y: e.clientY }
	}
	/** The ⋯ menu; on a phone, a card with the same rows. */
	const menu = pageMenu(
		() => node?.title || 'Untitled',
		() => {
			const id = node?.id
			if (!id) return []
			return [
				...textRows(id, blockTree.text),
				...(peeked ? [] : modeRows.of(id)),
				{ id: 'duplicate', label: 'Duplicate', icon: 'copy', group: 'page', run: () => void blockTree.duplicate(id) },
				{ id: 'move', label: 'Move to…', icon: 'corner-up-right', group: 'page', run: () => blockTree.askMove(id) },
				{ id: 'export', label: 'Export as Markdown', icon: 'download', group: 'page', run: () => void blockTree.exportMarkdown(id) },
				contentsRow('page'),
				{ id: 'trash', label: 'Move to Trash', icon: 'trash-2', group: 'trash', destructive: true, run: () => void blockTree.trash(id) },
			]
		},
	)
	const icons = iconSources()
	const crumbs = $derived(node ? blockTree.path(node.id).map((n) => ({ id: n.id, label: n.title || 'Untitled', icon: n.icon ?? 'lucide:file-text' })) : [])

	/** An uploaded cover or icon, kept in the page as a `data:` address as the editor keeps its pictures, so it outlives a reload (the shell's own fallback is a `blob:` link that doesn't). */
	const kept = (f: File) =>
		new Promise<string>((done, fail) => {
			const r = new FileReader()
			r.onload = () => done(String(r.result))
			r.onerror = () => fail(r.error)
			r.readAsDataURL(f)
		})

	/** Esc closes a side peek, as the kit's row pages: not from the text or the title (Esc there is theirs), nor one something took. */
	function onkeydown(e: KeyboardEvent) {
		if (as === 'side' && e.key === 'Escape' && !e.defaultPrevented && !(e.target as HTMLElement).closest('.pm-doc, textarea')) {
			e.preventDefault()
			blockTree.closePeek()
		}
	}
	$effect(() => {
		const id = node?.id
		return () => void (id && rowEditors.delete(id))
	})
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (the desk's right-click menu: the page's own menus are its blocks') -->
<div class="flex min-h-0 min-w-0 flex-1 flex-col" oncontextmenu={deskMenu} onfocusin={() => (blockTree.focused = peeked ? (node?.id ?? null) : null)}>
	<PageShell
		full
		cover={node?.picture ?? null}
		coverEditable={!!node}
		oncover={(p) => node && blockTree.setCover(node.id, p)}
		oncoverupload={(f) => node && void kept(f).then((src) => blockTree.setCover(node.id, { src, title: f.name }))}
		coverHeight={node?.coverHeight}
		oncoverheight={(h) => node && blockTree.setCoverHeight(node.id, h)}
		icon={node?.icon}
		onicon={node ? (i) => blockTree.setIcon(node.id, i) : undefined}
		oniconupload={(f) => node && void kept(f).then((src) => blockTree.setIcon(node.id, { type: 'picture', src, title: f.name }))}
		iconSources={icons}
		title={node?.title ?? ''}
		ontitleinput={(e) => node && blockTree.rename(node.id, e.currentTarget.value)}
		empty={node ? undefined : none}
		label={node ? `${node.title || 'Untitled'} page` : 'Page'}
		focusOnMount={!peeked && active}
		text={node ? blockTree.text.text(node.id) : undefined}
		{paper}
		focus={!peeked && writingModes.focus}
		desk={node && paper ? pageDesk.desk(node.id) : undefined}
		bind:deskRepositioning={() => !!node && pageDeskUi.edit === node.id, (on) => (pageDeskUi.edit = on && node ? node.id : null)}
		{onkeydown}
		data-testid={peeked ? `${as}-peek-page` : 'block-page'}
	>
		{#snippet bar()}
			{#if !peeked}
				{#if toggle}<SidebarToggle />{/if}
				{@render lead?.()}
				<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Back" disabled={!active || !blockTree.canGo(-1)} onclick={() => blockTree.travel(-1)} data-testid="page-back" {@attach shellTooltip(tip?.('page.back') ?? 'Back')}><ParasolIcon name="lucide:arrow-left" /></Button>
				<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Forward" disabled={!active || !blockTree.canGo(1)} onclick={() => blockTree.travel(1)} data-testid="page-forward" {@attach shellTooltip(tip?.('page.forward') ?? 'Forward')}><ParasolIcon name="lucide:arrow-right" /></Button>
			{:else if node}
				{#if as === 'side'}<Button variant="ghost" size="icon-sm" aria-label="Close" onclick={() => blockTree.closePeek()} data-testid="peek-close" {@attach shellTooltip('Close (Esc)')}><ParasolIcon name="lucide:panel-right-close" /></Button>{/if}
				<Button variant="ghost" size="icon-sm" aria-label="Open as full page" onclick={() => blockTree.go(node.id)} data-testid="peek-full" {@attach shellTooltip('Open as full page')}><ParasolIcon name="lucide:maximize-2" class="pw-bp-mirror" /></Button>
				<Button variant="ghost" size="icon-sm" aria-label="Open in {otherPeek} peek" onclick={() => blockTree.openPeek(node.id, otherPeek)} data-testid="peek-switch" {@attach shellTooltip(`Open in ${otherPeek} peek`)}><ParasolIcon name={otherPeek === 'side' ? 'lucide:panel-right' : 'lucide:app-window'} /></Button>
			{/if}
			{#if node}<Breadcrumbs items={crumbs} onnavigate={(to) => (peeked ? blockTree.openPeek(to, as === 'center' ? 'center' : 'side') : blockTree.go(to))} testid={peeked ? 'peek-path' : 'page-path'} />{/if}
			<span class="pw-bp-spacer"></span>
			{#if node}
				{@const fav = blockTree.isFavorite(node.id)}
				{#if writingModes.focus && !peeked}<FocusExitButton shortcut="Mod+Shift+M" />{/if}
				<Button variant="ghost" size="icon-sm" class={fav ? 'pw-bp-fav' : 'text-muted-foreground'} aria-label={fav ? 'Remove from Favorites' : 'Add to Favorites'} aria-pressed={fav} onclick={() => blockTree.setFavorite(node.id, !fav)} data-testid="page-favorite" {@attach shellTooltip(fav ? 'Remove from Favorites' : 'Add to Favorites')}><ParasolIcon name="lucide:star" /></Button>
				<DropdownMenu.Root bind:open={menu.open}>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}
							<Button {...props} variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Page menu" data-testid="block-page-menu" {@attach shellTooltip('Page menu')}><ParasolIcon name="lucide:ellipsis" /></Button>
						{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content align="end" class="min-w-56">
						{#if peeked}<DropdownMenu.Item onSelect={() => blockTree.go(node.id, { newTab: true })} data-testid="block-page-new-tab"><ParasolIcon name="lucide:app-window" />Open in New Tab</DropdownMenu.Item>{/if}
						<TextMenu id={node.id} store={blockTree.text} />
						{#if modes && !peeked}{@render modes(node.id)}{/if}
						<DropdownMenu.Separator />
						<DropdownMenu.Item onSelect={() => blockTree.duplicate(node.id)}><ParasolIcon name="lucide:copy" />Duplicate</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => blockTree.askMove(node.id)} data-testid="block-page-move"><ParasolIcon name="lucide:corner-up-right" />Move to…</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => void blockTree.exportMarkdown(node.id)} data-testid="block-page-export"><ParasolIcon name="lucide:download" />Export as Markdown</DropdownMenu.Item>
						<TableOfContentsMenu />
						<DropdownMenu.Separator />
						<DropdownMenu.Item onSelect={() => blockTree.trash(node.id)} data-testid="block-page-trash"><ParasolIcon name="lucide:trash-2" />Move to Trash</DropdownMenu.Item>
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			{/if}
			{#if onside && sideTip && !peeked}
				<Button variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label={sideTip.text} onclick={onside} data-testid="side-open" {@attach shellTooltip(sideTip)}><ParasolIcon name="lucide:panel-right" /></Button>
			{/if}
		{/snippet}

		{#if node}
			{#key `${node.id}:${blockTree.rev}:${outside}`}
				{#await blockTree.doc(node.id) then doc}
					<div class="pw-bp-body" data-toc-content>
						<PageEditor
							id={node.id}
							initialDoc={doc}
							label="{node.title || 'Untitled'} page"
							services={{ pages: blockTree.service }}
							find
							tableTools
							pictureBar
							footnotes
							toggleHeadings
							menuItems={textItems}
							extensions={[databaseBlocks(databaseHost), spellCheck(), ...pageAudio]}
							hemingway={!peeked && writingModes.on(node.id, 'hemingway') ? writingSetting.hemingway : null}
							onready={(e) => rowEditors.set(node.id, e)}
							onchange={(d, page) => blockTree.setDoc(page, d, me)}
							onexit={(d, page) => blockTree.setDoc(page, d, me)}
						/>
					</div>
				{/await}
			{/key}
		{/if}
	</PageShell>
</div>

{#snippet none()}
	<EmptyState icon="lucide:list-tree" title="No pages" description="Every page is in the Trash.">
		{#snippet actions()}<Button variant="outline" onclick={onadd} data-testid="page-add-empty">Add a Page</Button>{/snippet}
	</EmptyState>
{/snippet}

<style>
	/* At the page's top-left, so its arrows point up-left and down-right, as the kit's row pages. */
	:global(.pw-bp-mirror) {
		transform: scaleX(-1);
	}
	/* A favorite's star is filled. */
	:global(.pw-bp-fav svg) {
		fill: currentColor;
	}
	.pw-bp-spacer {
		flex: 1;
	}
	.pw-bp-body {
		min-height: calc(var(--parasol-space-12) * 2);
	}
</style>
