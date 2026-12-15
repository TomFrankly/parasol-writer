<!--
  The sidebar's rows: each opened folder (a root) and the folders inside it as a tree, then the
  tags. Folders drag onto each other (the kit's sidebarTree); notes drag onto folders from the
  notes list. A picked folder the browser hasn't let us write yet shows a lock: a click asks again.
-->
<script lang="ts">
	import { tick } from 'svelte'
	import { SidebarItem, SidebarSection, shellTooltip, sidebarTree, treeKeyTarget, type TreeDropZone } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { InlineEdit } from '@parasolui/ui/inline-edit'
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import type { IconValue } from '@parasolui/ui/icon-value'
	import { splitId, type Folder, type Tag, type Workspace } from '../lib/workspace/workspace.svelte'
	import { NOTE_DRAG } from './drag'

	let {
		ws,
		rail = false,
		renaming = $bindable(null),
		onpick,
		ontag,
		onnewfolder,
		onrename,
		ondelete,
		onmove,
		ondropnote,
		onclose,
		onunlock,
		onopenfolder,
	}: {
		ws: Workspace
		/** The sidebar is a rail of icons: no section buttons. */
		rail?: boolean
		/** The folder whose name is being typed. */
		renaming?: string | null
		onpick: (id: string, fromKeys: boolean) => void
		ontag: (id: string, fromKeys: boolean) => void
		onnewfolder: (parent: string) => void
		onrename: (id: string, name: string) => void
		ondelete: (id: string) => void
		/** A folder dropped into another. */
		onmove: (id: string, into: string) => void
		ondropnote: (noteId: string, folderId: string) => void
		onclose: (rootId: string) => void
		onunlock: (rootId: string) => void
		onopenfolder: () => void
	} = $props()

	let box = $state<HTMLElement | null>(null)
	let folderMenuFor = $state<unknown>()
	let tagMenuFor = $state<unknown>()
	/** The folder a note is being dragged over. */
	let dropOn = $state<string | null>(null)

	const FOLDER: IconValue = { type: 'icon', name: 'lucide:folder' }
	const OPEN: IconValue = { type: 'icon', name: 'lucide:folder-open' }
	const DEVICE: IconValue = { type: 'icon', name: 'lucide:database' }
	const LOCKED: IconValue = { type: 'icon', name: 'lucide:lock' }
	const TAG: IconValue = { type: 'icon', name: 'lucide:hash' }
	function iconOf(f: Folder): IconValue {
		if (f.parent === null) {
			const r = ws.roots.find((x) => x.id === f.root)
			if (r && !r.fs) return LOCKED
			if (r?.kind === 'private') return DEVICE
		}
		return ws.folder === f.id && !ws.tag ? OPEN : FOLDER
	}
	const counts = $derived.by(() => {
		const c: Record<string, number> = {}
		for (const n of ws.notes) c[n.folder] = (c[n.folder] ?? 0) + 1
		return c
	})
	const row = (id: string | null) => (id ? box?.querySelector<HTMLElement>(`[data-tree-node="${CSS.escape(id)}"]`) : null)
	const isRoot = (id: string) => splitId(id).path === ''
	const parentOf = (id: string) => ws.folders.find((f) => f.id === id)?.parent ?? null

	// Folders dragged in the tree: onto a folder goes inside it; before or after one goes beside it.
	function canDrop(id: string, to: string, zone: TreeDropZone) {
		if (isRoot(id) || splitId(id).root !== splitId(to).root) return false
		const into = zone === 'inside' ? to : parentOf(to)
		if (!into) return false
		return into !== parentOf(id) && into !== id && !splitId(into).path.startsWith(`${splitId(id).path}/`)
	}
	function drop(id: string, to: string, zone: TreeDropZone) {
		const into = zone === 'inside' ? to : parentOf(to)
		if (into) onmove(id, into)
	}

	// Notes dragged from the list (the browser's drag and drop, which the list's rows start).
	function noteOver(e: DragEvent, f: Folder) {
		if (!e.dataTransfer?.types.includes(NOTE_DRAG)) return
		e.preventDefault()
		e.dataTransfer.dropEffect = 'move'
		dropOn = f.id
	}
	function noteDrop(e: DragEvent, f: Folder) {
		const id = e.dataTransfer?.getData(NOTE_DRAG)
		dropOn = null
		if (!id) return
		e.preventDefault()
		ondropnote(id, f.id)
	}

	function keys(e: KeyboardEvent, f: Folder | null, tagId?: string) {
		if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
		const to = treeKeyTarget([...(box?.querySelectorAll<HTMLElement>('[data-tree-node]') ?? [])], e.currentTarget as HTMLElement, e.key)
		if (to) {
			e.preventDefault()
			to.focus()
			to.scrollIntoView({ block: 'nearest' })
			return
		}
		if (tagId) {
			if (e.key === 'ArrowRight' || e.key === 'Enter') (e.preventDefault(), ontag(tagId, true))
			return
		}
		if (!f) return
		const kids = ws.foldersIn(f.id).length > 0
		if (e.key === 'ArrowRight' && kids && !ws.open[f.id]) return
		if (e.key === 'ArrowRight') (e.preventDefault(), onpick(f.id, true))
		else if (e.key === 'ArrowLeft' && !(kids && ws.open[f.id]) && f.parent) (e.preventDefault(), row(f.parent)?.focus())
		else if (e.key === 'F2' && f.parent) (e.preventDefault(), (renaming = f.id))
	}

	async function renamed(id: string, text: string | null) {
		renaming = null
		if (text) onrename(id, text)
		await tick()
		row(id)?.focus()
	}
	/** A root folder's own row opens (its folders show) the first time it's seen. */
	$effect(() => {
		for (const f of ws.folders) if (f.parent === null && ws.open[f.id] === undefined) ws.setOpen(f.id, true)
	})
	const tagFor = $derived(ws.tags.find((t) => t.id === tagMenuFor))
</script>

<div class="pw-nav" bind:this={box}>
	<ContextMenu.Root bind:value={folderMenuFor}>
		{@const target = ws.folders.find((f) => f.id === folderMenuFor)}
		{@const targetRoot = target && target.parent === null ? ws.roots.find((r) => r.id === target.root) : undefined}
		<div class="pw-section" {@attach sidebarTree({ canDrop, drop, open: (id) => ws.setOpen(id, true) })}>
			<SidebarSection label="Folders">
				{#each ws.foldersIn(null) as f (f.id)}{@render tree(f)}{/each}
			</SidebarSection>
			{#if !rail}
				<Button variant="ghost" size="icon-xs" class="pw-section-add" aria-label="Open Folder" onclick={onopenfolder} data-testid="open-folder" {@attach shellTooltip('Open Folder…')}>
					<ParasolIcon name="lucide:folder-input" class="size-3.5" />
				</Button>
			{/if}
		</div>
		<ContextMenu.Content class="min-w-48" data-testid="folder-menu">
			{#if target}
				<ContextMenu.Item onSelect={() => onnewfolder(target.id)} data-testid="folder-menu-new"><ParasolIcon name="lucide:folder-plus" />New Folder</ContextMenu.Item>
				{#if target.parent !== null}
					<ContextMenu.Item onSelect={() => (renaming = target.id)}><ParasolIcon name="lucide:pencil" />Rename<ContextMenu.Shortcut keys="F2" /></ContextMenu.Item>
					<ContextMenu.Separator />
					<ContextMenu.Item onSelect={() => ondelete(target.id)} data-testid="folder-menu-delete"><ParasolIcon name="lucide:trash-2" />Move to Trash</ContextMenu.Item>
				{:else if targetRoot}
					{#if !targetRoot.fs}
						<ContextMenu.Item onSelect={() => onunlock(targetRoot.id)}><ParasolIcon name="lucide:lock" />Allow Editing…</ContextMenu.Item>
					{/if}
					<ContextMenu.Separator />
					<ContextMenu.Item onSelect={() => onclose(targetRoot.id)}><ParasolIcon name="lucide:x" />Close Folder</ContextMenu.Item>
				{/if}
			{/if}
		</ContextMenu.Content>
	</ContextMenu.Root>

	{#if ws.tags.length}
		<ContextMenu.Root bind:value={tagMenuFor}>
			<SidebarSection label="Tags">
				{#each ws.tags as t (t.id)}{@render tagRow(t)}{/each}
			</SidebarSection>
			<ContextMenu.Content class="min-w-48">
				{#if tagFor}<ContextMenu.Item onSelect={() => ontag(tagFor.id, false)}><ParasolIcon name="lucide:hash" />Show Notes</ContextMenu.Item>{/if}
			</ContextMenu.Content>
		</ContextMenu.Root>
	{/if}
</div>

{#snippet tree(f: Folder)}
	{#if renaming === f.id}
		<li>
			<InlineEdit editing value={f.name} label="Folder name" placeholder="New Folder" fieldClass="m-0 h-8 w-full px-2 py-0" oncommit={(text) => renamed(f.id, text)} oncancel={() => renamed(f.id, null)} data-testid="folder-rename" />
		</li>
	{:else}
		{@const kids = ws.foldersIn(f.id)}
		{@const locked = f.parent === null && !ws.roots.find((r) => r.id === f.root)?.fs}
		<ContextMenu.Trigger value={f.id}>
			{#snippet child({ props })}
				{@const rowProps = {
					...props,
					icon: iconOf(f),
					label: f.name,
					count: locked ? undefined : (counts[f.id] ?? 0),
					active: ws.folder === f.id && !ws.tag,
					class: `pw-row${dropOn === f.id ? ' pw-drop' : ''}${f.parent === null ? ' pw-root' : ''}`,
					onclick: (e: MouseEvent) => (locked ? onunlock(f.root) : onpick(f.id, e.detail === 0)),
					onkeydown: (e: KeyboardEvent) => (props.onkeydown(e), keys(e, f)),
					ondragover: (e: DragEvent) => noteOver(e, f),
					ondragleave: (): void => {
						if (dropOn === f.id) dropOn = null
					},
					ondrop: (e: DragEvent) => noteDrop(e, f),
					'data-tree-node': f.id,
					'data-testid': f.parent === null ? 'root-folder' : 'folder',
				}}
				{#if kids.length}
					<SidebarItem {...rowProps} bind:expanded={() => !!ws.open[f.id], (v) => ws.setOpen(f.id, v)}>
						{#snippet menu()}<ContextMenu.Grip label="Folder menu" icon="lucide:ellipsis" value={f.id} />{/snippet}
						{#each kids as k (k.id)}{@render tree(k)}{/each}
					</SidebarItem>
				{:else}
					<SidebarItem {...rowProps}>
						{#snippet menu()}<ContextMenu.Grip label="Folder menu" icon="lucide:ellipsis" value={f.id} />{/snippet}
					</SidebarItem>
				{/if}
			{/snippet}
		</ContextMenu.Trigger>
	{/if}
{/snippet}

{#snippet tagRow(t: Tag)}
	<ContextMenu.Trigger value={t.id}>
		{#snippet child({ props })}
			<SidebarItem
				{...props}
				icon={TAG}
				label={t.label}
				count={t.count}
				active={ws.tag === t.id}
				class="pw-row"
				onclick={(e: MouseEvent) => ontag(t.id, e.detail === 0)}
				onkeydown={(e: KeyboardEvent) => (props.onkeydown(e), keys(e, null, t.id))}
				data-tree-node="tag:{t.id}"
				data-testid="tag"
			/>
		{/snippet}
	</ContextMenu.Trigger>
{/snippet}

<style>
	/* A roomier tree than the kit's default: taller rows, the icon on a tile with room round it,
	   and the label at the notes list's inset, so the two panes line up. */
	.pw-nav :global(.pw-row.parasol-sidebar-item) {
		height: calc(var(--parasol-row-h) + var(--parasol-space-1));
		gap: var(--parasol-space-2-5);
	}
	/* The tile is drawn round the icon (a fill and a ring of the same color), so the icon keeps the
	   kit's column and the label its inset. */
	.pw-nav :global(.pw-row > .parasol-sidebar-icon) {
		border-radius: var(--parasol-radius-2);
		background: var(--parasol-tint-hover);
		box-shadow: 0 0 0 var(--parasol-space-0-5) var(--parasol-tint-hover);
		color: var(--muted-foreground);
	}
	.pw-nav :global(.pw-row[data-active] > .parasol-sidebar-icon) {
		color: var(--foreground);
	}
	/* A folder a note is dragged over: ringed, as the tree's own drop inside. */
	.pw-nav :global(.pw-row.pw-drop) {
		background: var(--parasol-tint-hover);
		box-shadow: inset 0 0 0 1.5px var(--primary);
	}
	/* workaround: SidebarSection has no actions slot, so Open Folder is placed over its heading. */
	.pw-section {
		position: relative;
	}
	.pw-section > :global(.pw-section-add) {
		position: absolute;
		inset-block-start: 0;
		inset-inline-end: var(--parasol-space-1);
		opacity: 0;
	}
	.pw-section:hover > :global(.pw-section-add),
	.pw-section:focus-within > :global(.pw-section-add) {
		opacity: 1;
	}
	@media (hover: none) {
		.pw-section > :global(.pw-section-add) {
			opacity: 1;
		}
	}
</style>
