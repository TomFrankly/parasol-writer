<!--
  A Block Tree's open page, in the kit's page shell (PageShell): a bar with the page's path
  (Breadcrumbs) and its ⋯ menu; then its cover, icon and title (changed in place), and its text in
  the kit's PageEditor, where the pages inside it are page blocks (`/page` makes one; the tree is the
  pages service). `@` finds other pages; a page's chip opens it.
-->
<script lang="ts">
	import { onDestroy } from 'svelte'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { TableOfContentsMenu } from '@parasolui/ui/table-of-contents'
	import { Breadcrumbs, EmptyState, SidebarToggle, shellTooltip } from '@parasolui/ui/desktop'
	import { iconSources } from '@parasolui/ui/icon-value'
	import PageEditor from '@parasolui/editor/page-editor'
	import { PageShell } from '@parasolui/views'
	import { setMentionSource } from '@parasolui/editor'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'

	let { onadd }: { /** Add a Page when there's none (every page in the trash). */ onadd: () => void } = $props()

	const node = $derived(blockTree.page)
	const icons = iconSources()
	const lucideName = (icon: unknown) => (typeof icon === 'string' && icon.startsWith('lucide:') ? icon : 'lucide:file-text')
	const crumbs = $derived(node ? blockTree.path(node.id).map((n) => ({ id: n.id, label: n.title || 'Untitled', icon: n.icon ?? 'lucide:file-text' })) : [])

	// `@` finds pages by title through the tree's pages service; a page's chip opens it.
	const PREFIX = 'page:'
	$effect(() => {
		const svc = blockTree.service
		setMentionSource({
			search: (q) => svc.search(q).map((p) => ({ id: PREFIX + p.id, label: p.title || 'Untitled', group: 'Page', icon: lucideName(p.icon), hint: svc.path(p.id).at(-2)?.title })),
			get: (m) => {
				const p = m.startsWith(PREFIX) ? svc.get(m.slice(PREFIX.length)) : null
				return p && !p.trashed ? { label: p.title || 'Untitled', icon: 'lucide:file-text' } : null
			},
			open: (m) => m.startsWith(PREFIX) && svc.open!(m.slice(PREFIX.length)),
		})
	})
	/** An uploaded cover or icon, kept in the page as a `data:` address as the editor keeps its pictures, so it outlives a reload (the shell's own fallback is a `blob:` link that doesn't). */
	const kept = (f: File) =>
		new Promise<string>((done, fail) => {
			const r = new FileReader()
			r.onload = () => done(String(r.result))
			r.onerror = () => fail(r.error)
			r.readAsDataURL(f)
		})

	onDestroy(() => setMentionSource({ search: () => [], get: () => null }))
</script>

<div class="flex min-h-0 min-w-0 flex-1 flex-col">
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
		data-testid="block-page"
	>
		{#snippet bar()}
			<SidebarToggle />
			{#if node}<Breadcrumbs items={crumbs} onnavigate={(id) => blockTree.go(id)} testid="page-path" />{:else}<span class="pw-bp-spacer"></span>{/if}
			{#if node}
				<DropdownMenu.Root>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}
							<Button {...props} variant="ghost" size="icon-sm" class="text-muted-foreground" aria-label="Page menu" data-testid="block-page-menu" {@attach shellTooltip('Page menu')}><ParasolIcon name="lucide:ellipsis" /></Button>
						{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content align="end" class="min-w-56">
						<DropdownMenu.Item onSelect={() => blockTree.add(node.id)}><ParasolIcon name="lucide:plus" />Add a Page Inside</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => blockTree.service.duplicate(node.id)}><ParasolIcon name="lucide:copy" />Duplicate</DropdownMenu.Item>
						<DropdownMenu.Item onSelect={() => void blockTree.exportMarkdown(node.id)} data-testid="block-page-export"><ParasolIcon name="lucide:download" />Export as Markdown</DropdownMenu.Item>
						<TableOfContentsMenu />
						<DropdownMenu.Separator />
						<DropdownMenu.Item onSelect={() => blockTree.trash(node.id)} data-testid="block-page-trash"><ParasolIcon name="lucide:trash-2" />Move to Trash</DropdownMenu.Item>
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			{/if}
		{/snippet}

		{#if node}
			{#key `${node.id}:${blockTree.rev}`}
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
							onchange={(d, page) => blockTree.setDoc(page, d)}
							onexit={(d, page) => blockTree.setDoc(page, d)}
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
	.pw-bp-spacer {
		flex: 1;
	}
	.pw-bp-body {
		min-height: calc(var(--parasol-space-12) * 2);
	}
</style>
