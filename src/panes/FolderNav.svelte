<!--
  The sidebar's rows: All Notes and Bookmarks, then each opened folder (a root) and the folders inside it as a tree, then the
  tags. Folders drag onto each other (the kit's sidebarTree); notes drag onto folders from the
  notes list. A picked folder the browser hasn't let us write yet shows a lock: a click asks again.
  With Show Notes on (Settings › General, or the Folders heading's ⋯ menu) each folder's notes and
  files sit under it, as Obsidian's and VS Code's file trees have them: a folder opens in place and a
  note opens from its row.
-->
<script lang="ts">
	import { tick } from 'svelte'
	import { SidebarItem, SidebarSection, sidebarTree, treeKeyTarget, type TreeDropZone } from '@parasolui/ui/desktop'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { InlineEdit } from '@parasolui/ui/inline-edit'
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import { sameIcon, type IconValue } from '@parasolui/ui/icon-value'
	import { picker } from '@parasolui/ui/icon-picker/picker'
	import * as Popover from '@parasolui/ui/popover'
	import { folderIcon, icons, tileStyle } from '../lib/workspace/icons.svelte'
	import { splitId, type Folder, type Tag, type Workspace } from '../lib/workspace/workspace.svelte'
	import { NOTE_DRAG } from './drag'
	import { canPickFolders } from '../lib/fs/handle-fs'
	import { bookmarks } from '../lib/workspace/bookmarks.svelte'
	import { sections, setSection } from '../lib/workspace/sidebar-sections.svelte'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { Button } from '@parasolui/ui/button'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { appSettings } from '../lib/app-settings.svelte'
	import { KIND_ICON, type Attachment } from '../lib/workspace/attachments.svelte'
	import type { TreeEntry, TreeFiles } from '../lib/workspace/tree-files.svelte'

	let {
		ws,
		rail = false,
		renaming = $bindable(null),
		onpick,
		ontag,
		onspecial,
		onnewfolder,
		onrename,
		ondelete,
		onmove,
		ondropnote,
		onclose,
		onunlock,
		onopenfolder,
		onimport,
		onexport,
		treeFiles,
		openFile = null,
		onopennote,
		onopenfile,
	}: {
		ws: Workspace
		/** The sidebar is a rail of icons: no section buttons. */
		rail?: boolean
		/** The folder whose name is being typed. */
		renaming?: string | null
		onpick: (id: string, fromKeys: boolean) => void
		ontag: (id: string, fromKeys: boolean) => void
		/** All Notes or Bookmarks picked. */
		onspecial: (which: 'all' | 'bookmarks') => void
		onnewfolder: (parent: string) => void
		onrename: (id: string, name: string) => void
		ondelete: (id: string) => void
		/** A folder dropped into another. */
		onmove: (id: string, into: string) => void
		ondropnote: (noteId: string, folderId: string) => void
		onclose: (rootId: string) => void
		onunlock: (rootId: string) => void
		onopenfolder: () => void
		/** Import Notes… from a folder's menu: Markdown files or a zip, into it. */
		onimport?: (folderId: string) => void
		/** Export Folder from its menu: the folder as a zip. */
		onexport?: (folderId: string) => void
		/** The folder tree's notes and files (Show Notes). */
		treeFiles?: TreeFiles
		/** The attachment in the active tab: its row shows picked. */
		openFile?: string | null
		/** A note's row in the tree picked. */
		onopennote?: (id: string, fromKeys: boolean) => void
		/** A file's row in the tree picked. */
		onopenfile?: (file: Attachment) => void
	} = $props()

	const s = appSettings.current
	/** Notes (and files) show in the tree, under their folders. Not in a rail. */
	const showNotes = $derived(!!treeFiles && s.treeNotes && !rail)
	const order = $derived({ notes: showNotes, files: s.treeFiles, sort: s.treeSort, foldersFirst: s.foldersFirst })
	const entriesOf = (id: string): TreeEntry[] => (treeFiles && showNotes ? treeFiles.entries(id, order) : ws.foldersIn(id).map((f) => ({ kind: 'folder', id: f.id, name: f.name, folder: f })))
	/** The open note's folders open, so its row shows (as VS Code's tree follows the open file). */
	$effect(() => {
		if (!showNotes || !ws.note) return
		const n = ws.notes.find((x) => x.id === ws.note)
		if (n) for (const f of ws.pathTo(n.folder)) if (!ws.open[f.id]) ws.setOpen(f.id, true)
	})
	function collapseAll() {
		const next: Record<string, boolean> = {}
		for (const f of ws.folders) next[f.id] = f.parent === null
		ws.open = next
	}
	async function revealNote() {
		const n = ws.notes.find((x) => x.id === ws.note)
		if (!n) return
		setSection('folders', true)
		for (const f of ws.pathTo(n.folder)) ws.setOpen(f.id, true)
		await tick()
		const r = row(n.id)
		r?.scrollIntoView({ block: 'nearest' })
		r?.focus()
	}

	let box = $state<HTMLElement | null>(null)
	let folderMenuFor = $state<unknown>()
	let folderMenuOpen = $state(false)
	let tagMenuFor = $state<unknown>()
	/** The folder a note is being dragged over. */
	let dropOn = $state<string | null>(null)

	const iconOf = (f: Folder): IconValue => folderIcon(ws, f, true)

	// workaround: IconPicker opens only from its own button, so a row's menu anchors one in a Popover.
	// Change Icon from a folder's or a tag's menu: the picker beside its row.
	let picking = $state<{ kind: 'folder' | 'tag'; id: string } | null>(null)
	function changeIcon(kind: 'folder' | 'tag', id: string) {
		// After the menu has closed and put focus back on its row, so the picker's search keeps it,
		// and once the picker's code is in (its own chunk, fetched when a menu opens).
		const loaded = picker.load()
		requestAnimationFrame(() => requestAnimationFrame(() => void loaded.then((ok) => ok && (picking = { kind, id }))))
	}
	// A row's menu has Change Icon: the picker's code starts coming as the menu opens.
	$effect(() => {
		if (folderMenuOpen || tagMenuFor !== undefined) picker.preload()
	})
	function picked(icon: IconValue | null) {
		const was = picking && (picking.kind === 'tag' ? icons.tag(picking.id) : iconOf(ws.folders.find((f) => f.id === picking?.id) ?? ws.folders[0]))
		if (picking?.kind === 'folder') icons.setFolder(picking.id, icon)
		else if (picking) icons.setTag(picking.id, icon)
		// Color recolors the icon shown, and Background gives an emoji its tile: the picker stays open
		// for the icon itself (as EditableIcon's).
		if (icon && was && sameIcon(icon, was)) return
		const id = picking && (picking.kind === 'tag' ? `tag:${picking.id}` : picking.id)
		picking = null
		void tick().then(() => row(id)?.focus())
	}
	/** The picker opened from a menu: its search takes focus (not the popover's first button). */
	function pickerFocus(e: Event) {
		e.preventDefault()
		requestAnimationFrame(() => box?.ownerDocument.querySelector<HTMLInputElement>('[role="dialog"][data-testid="icon-picker"] input')?.focus())
	}
	const row = (id: string | null) => (id ? box?.querySelector<HTMLElement>(`[data-tree-node="${CSS.escape(id)}"]`) : null)
	const isRoot = (id: string) => splitId(id).path === ''
	const noteOf = (id: string) => ws.notes.find((n) => n.id === id)
	const isFolder = (id: string) => ws.folders.some((f) => f.id === id)
	/** The folder a row is in: a folder's parent, a note's or a file's folder. */
	const parentOf = (id: string) => ws.folders.find((f) => f.id === id)?.parent ?? noteOf(id)?.folder ?? treeFiles?.file(id)?.folder ?? null

	// Folders dragged in the tree: onto a folder goes inside it; before or after one goes beside it.
	function canDrop(id: string, to: string, zone: TreeDropZone) {
		// A note in the tree: into another folder (onto it, or beside a row in it). Files stay put.
		const n = noteOf(id)
		if (n) {
			const into = zone === 'inside' ? to : parentOf(to)
			return !!into && isFolder(into) && into !== n.folder
		}
		if (!isFolder(id)) return false
		if (isRoot(id) || splitId(id).root !== splitId(to).root) return false
		const into = zone === 'inside' ? to : parentOf(to)
		if (!into) return false
		return into !== parentOf(id) && into !== id && !splitId(into).path.startsWith(`${splitId(id).path}/`)
	}
	function drop(id: string, to: string, zone: TreeDropZone) {
		const into = zone === 'inside' ? to : parentOf(to)
		if (!into) return
		if (noteOf(id)) ondropnote(id, into)
		else onmove(id, into)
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
		const node = (e.currentTarget as HTMLElement).dataset.treeNode ?? ''
		if (node.startsWith('special:')) {
			if (e.key === 'ArrowRight' || e.key === 'Enter') (e.preventDefault(), onspecial(node.slice(8) as 'all' | 'bookmarks'))
			return
		}
		if (tagId) {
			if (e.key === 'ArrowRight' || e.key === 'Enter') (e.preventDefault(), ontag(tagId, true))
			return
		}
		if (!f) {
			const id = (e.currentTarget as HTMLElement).dataset.treeNode ?? ''
			if (e.key === 'Enter') {
				e.preventDefault()
				const file = treeFiles?.file(id)
				if (file) onopenfile?.(file)
				else onopennote?.(id, true)
			} else if (e.key === 'ArrowLeft') {
				const up = parentOf(id)
				if (up) (e.preventDefault(), row(up)?.focus())
			}
			return
		}
		const kids = entriesOf(f.id).length > 0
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
	// A note dropped on Bookmarks is bookmarked.
	let bookmarkDrop = $state(false)
	function bookmarkOver(e: DragEvent) {
		if (!e.dataTransfer?.types.includes(NOTE_DRAG)) return
		e.preventDefault()
		e.dataTransfer.dropEffect = 'link'
		bookmarkDrop = true
	}
	function bookmarkDropped(e: DragEvent) {
		const id = e.dataTransfer?.getData(NOTE_DRAG)
		bookmarkDrop = false
		if (!id) return
		e.preventDefault()
		if (!bookmarks.has(id)) bookmarks.toggle(id)
	}
	const tagFor = $derived(ws.tags.find((t) => t.id === tagMenuFor))
</script>

<div class="pw-nav" bind:this={box}>
	<SidebarSection>
		<SidebarItem icon={{ type: 'icon', name: 'lucide:files' }} label="All Notes" active={ws.special === 'all'} class="pw-row" style={tileStyle({ type: 'icon', name: 'lucide:files' })} onclick={() => onspecial('all')} data-tree-node="special:all" onkeydown={(e: KeyboardEvent) => keys(e, null)} data-testid="all-notes" />
		<SidebarItem icon={{ type: 'icon', name: 'lucide:bookmark' }} label="Bookmarks" active={ws.special === 'bookmarks'} class="pw-row{bookmarkDrop ? ' pw-drop' : ''}" style={tileStyle({ type: 'icon', name: 'lucide:bookmark' })} onclick={() => onspecial('bookmarks')} data-tree-node="special:bookmarks" onkeydown={(e: KeyboardEvent) => keys(e, null)} ondragover={bookmarkOver} ondragleave={() => (bookmarkDrop = false)} ondrop={bookmarkDropped} data-testid="bookmarks" />
	</SidebarSection>
	<ContextMenu.Root bind:value={folderMenuFor} bind:open={folderMenuOpen}>
		{@const target = ws.folders.find((f) => f.id === folderMenuFor)}
		{@const targetRoot = target && target.parent === null ? ws.roots.find((r) => r.id === target.root) : undefined}
		<!-- On touch a folder drags once held; the long press opened its menu, which goes when it moves. -->
		<div {@attach sidebarTree({ canDrop, drop, open: (id) => ws.setOpen(id, true), hold: () => () => (folderMenuOpen = false) })}>
			<SidebarSection label="Folders" collapsible bind:open={() => sections.current.folders, (v) => setSection('folders', v)} actions={treeFiles ? foldersMenu : undefined}>
				{#each ws.foldersIn(null) as f (f.id)}{@render tree(f)}{/each}
				{#if !rail && canPickFolders()}
					<SidebarItem icon="lucide:folder-input" label="Open Folder…" class="pw-row pw-add" push={false} onclick={onopenfolder} data-testid="sidebar-open-folder" />
				{/if}
			</SidebarSection>
		</div>
		<ContextMenu.Content class="min-w-48" data-testid="folder-menu">
			{#if target}
				<ContextMenu.Item onSelect={() => onnewfolder(target.id)} data-testid="folder-menu-new"><ParasolIcon name="lucide:folder-plus" />New Folder</ContextMenu.Item>
				<ContextMenu.Item onSelect={() => changeIcon('folder', target.id)} data-testid="folder-menu-icon"><ParasolIcon name="lucide:smile" />Change Icon</ContextMenu.Item>
				{#if target.parent !== null}
					<ContextMenu.Item onSelect={() => (renaming = target.id)}><ParasolIcon name="lucide:pencil" />Rename<ContextMenu.Shortcut keys="F2" /></ContextMenu.Item>
				{/if}
				{#if (onimport || onexport) && ws.rootOf(target.id)?.fs}
					<!-- A phone's way to bring notes in and take them out (it can't open a folder). -->
					<ContextMenu.Separator />
					{#if onimport}<ContextMenu.Item onSelect={() => onimport(target.id)} data-testid="folder-menu-import"><ParasolIcon name="lucide:file-up" />Import Notes…</ContextMenu.Item>{/if}
					{#if onexport}<ContextMenu.Item onSelect={() => onexport(target.id)} data-testid="folder-menu-export"><ParasolIcon name="lucide:archive" />Export Folder</ContextMenu.Item>{/if}
				{/if}
				{#if target.parent !== null}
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
			<SidebarSection label="Tags" collapsible bind:open={() => sections.current.tags, (v) => setSection('tags', v)}>
				{#each ws.tags as t (t.id)}{@render tagRow(t)}{/each}
			</SidebarSection>
			<ContextMenu.Content class="min-w-48">
				{#if tagFor}
					<ContextMenu.Item onSelect={() => ontag(tagFor.id, false)}><ParasolIcon name="lucide:hash" />Show Notes</ContextMenu.Item>
					<ContextMenu.Item onSelect={() => changeIcon('tag', tagFor.id)} data-testid="tag-menu-icon"><ParasolIcon name="lucide:smile" />Change Icon</ContextMenu.Item>
				{/if}
			</ContextMenu.Content>
		</ContextMenu.Root>
	{/if}
	<Popover.Root bind:open={() => !!picking, (v) => !v && (picking = null)}>
		<Popover.Content customAnchor={picking ? row(picking.kind === 'tag' ? `tag:${picking.id}` : picking.id) : null} side="right" align="start" class="h-[min(26rem,70vh)] w-[min(24rem,calc(100vw-1rem))] p-0" trapFocus={false} onOpenAutoFocus={pickerFocus} aria-label={picking?.kind === 'tag' ? 'Change the tag icon' : 'Change the folder icon'} data-testid="icon-picker">
			{#if picking && picker.current}
				{@const IconPicker = picker.current}
				<IconPicker value={picking.kind === 'tag' ? icons.tag(picking.id) : iconOf(ws.folders.find((f) => f.id === picking?.id) ?? ws.folders[0])} label={picking.kind === 'tag' ? 'Tag icon' : 'Folder icon'} backgrounds onpick={(icon) => picked(icon)} onremove={() => picked(null)} />
			{/if}
		</Popover.Content>
	</Popover.Root>
</div>

{#snippet tree(f: Folder)}
	{#if renaming === f.id}
		<li>
			<InlineEdit editing value={f.name} label="Folder name" placeholder="New Folder" fieldClass="m-0 h-8 w-full px-2 py-0" oncommit={(text) => renamed(f.id, text)} oncancel={() => renamed(f.id, null)} data-testid="folder-rename" />
		</li>
	{:else}
		{@const kids = entriesOf(f.id)}
		{@const locked = f.parent === null && !ws.roots.find((r) => r.id === f.root)?.fs}
		<ContextMenu.Trigger value={f.id}>
			{#snippet child({ props })}
				{@const rowProps = {
					...props,
					icon: iconOf(f),
					label: f.name,
					active: !showNotes && ws.folder === f.id && ws.inFolder,
					style: tileStyle(iconOf(f)),
					class: `pw-row${dropOn === f.id ? ' pw-drop' : ''}${f.parent === null ? ' pw-root' : ''}`,
					onclick: (e: MouseEvent) => (locked ? onunlock(f.root) : (showNotes && kids.length && ws.setOpen(f.id, !ws.open[f.id]), onpick(f.id, e.detail === 0))),
					onkeydown: (e: KeyboardEvent) => (props.onkeydown(e), keys(e, f)),
					ondragover: (e: DragEvent) => noteOver(e, f),
					ondragleave: (): void => {
						if (dropOn === f.id) dropOn = null
					},
					ondrop: (e: DragEvent) => noteDrop(e, f),
					// On a phone a folder with its notes in the tree opens in place: no screen of its own.
					push: !showNotes,
					'data-tree-node': f.id,
					'data-testid': f.parent === null ? 'root-folder' : 'folder',
				}}
				{#if kids.length}
					<SidebarItem {...rowProps} bind:expanded={() => !!ws.open[f.id], (v) => ws.setOpen(f.id, v)}>
						{#snippet menu()}<ContextMenu.Grip label="Folder menu" icon="lucide:ellipsis" value={f.id} />{/snippet}
						{#each kids as k (k.id)}{@render entry(k)}{/each}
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

{#snippet entry(e: TreeEntry)}
	{#if e.kind === 'folder'}
		{@render tree(e.folder)}
	{:else}
		{@const icon = e.kind === 'file' ? KIND_ICON[e.file.kind] : 'lucide:file-text'}
		<SidebarItem
			{icon}
			label={e.name}
			active={e.kind === 'file' ? openFile === e.id : !openFile && ws.note === e.id}
			class="pw-row pw-leaf{e.kind === 'file' ? ' pw-file' : ''}"
			onclick={(ev: MouseEvent) => (e.kind === 'file' ? onopenfile?.(e.file) : onopennote?.(e.id, ev.detail === 0))}
			onkeydown={(ev: KeyboardEvent) => keys(ev, null)}
			data-tree-node={e.id}
			data-testid={e.kind === 'file' ? 'tree-file' : 'tree-note'}
		/>
	{/if}
{/snippet}

{#snippet foldersMenu()}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="icon-xs" aria-label="Folder options" data-testid="folders-menu" {@attach shellTooltip('Folder options')}>
					<ParasolIcon name="lucide:ellipsis" class="size-4" />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="start" class="min-w-52" data-testid="folders-menu-content">
			<DropdownMenu.CheckboxItem bind:checked={s.treeNotes} data-testid="folders-show-notes">Show Notes</DropdownMenu.CheckboxItem>
			<DropdownMenu.CheckboxItem bind:checked={s.treeFiles} disabled={!s.treeNotes} data-testid="folders-show-files">Show Files</DropdownMenu.CheckboxItem>
			{#if s.treeNotes}
				<DropdownMenu.Separator />
				<DropdownMenu.Sub>
					<DropdownMenu.SubTrigger data-testid="folders-sort">Sort By</DropdownMenu.SubTrigger>
					<DropdownMenu.SubContent class="min-w-44">
						<DropdownMenu.RadioGroup bind:value={s.treeSort}>
							<DropdownMenu.RadioItem value="name" data-testid="folders-sort-name">Name</DropdownMenu.RadioItem>
							<DropdownMenu.RadioItem value="modified" data-testid="folders-sort-modified">Date Modified</DropdownMenu.RadioItem>
						</DropdownMenu.RadioGroup>
					</DropdownMenu.SubContent>
				</DropdownMenu.Sub>
				<DropdownMenu.CheckboxItem bind:checked={s.foldersFirst} data-testid="folders-first">Folders First</DropdownMenu.CheckboxItem>
			{/if}
			<DropdownMenu.Separator />
			<DropdownMenu.Item onSelect={collapseAll} data-testid="folders-collapse"><ParasolIcon name="lucide:chevrons-down-up" />Collapse All</DropdownMenu.Item>
			{#if s.treeNotes}
				<DropdownMenu.Item disabled={!ws.note} onSelect={() => void revealNote()} data-testid="folders-reveal"><ParasolIcon name="lucide:locate-fixed" />Reveal Open Note</DropdownMenu.Item>
			{/if}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/snippet}

{#snippet tagRow(t: Tag)}
	<ContextMenu.Trigger value={t.id}>
		{#snippet child({ props })}
			<SidebarItem
				{...props}
				icon={icons.tag(t.id)}
				style={tileStyle(icons.tag(t.id))}
				label={t.label}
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
		gap: var(--parasol-space-3);
		/* Room for the tile's ring inside the row (the tree indents with its lists, not this). */
		padding-inline-start: var(--parasol-space-3);
	}
	:global(.parasol-sidebar[data-mode='rail']) .pw-nav :global(.pw-row.parasol-sidebar-item) {
		padding-inline-start: revert-layer;
	}
	/* A folder's chevron (shown on hover in place of its icon) sits in a box the size of the icon's
	   tile and right over it, so it's centered where the icon was. */
	.pw-nav :global(.parasol-sidebar-li:has(> .pw-row) > .parasol-sidebar-disclose) {
		inset-inline-start: calc(var(--parasol-space-3) - var(--parasol-space-1));
		width: calc(var(--parasol-icon-md) + 2 * var(--parasol-space-1));
		height: calc(var(--parasol-row-h) + var(--parasol-space-1));
	}
	/* Open Folder… reads as an action under the folders, not one of them. */
	.pw-nav :global(.pw-row.pw-add) {
		color: var(--muted-foreground);
	}
	/* The tile is drawn round the icon (a fill and a ring of the same color), so the icon keeps the
	   kit's column and the label its inset. */
	/* workaround: the kit has no icon tile outside the palette, so this draws one on its icon's classes. */
	/* A folder's or tag's icon on a tile of its color's tint, in the hue's text color (the command
	   palette's tiles). An emoji or a picture has no tile. */
	.pw-nav :global(.pw-row > .parasol-sidebar-icon[data-icon-type='icon']) {
		border-radius: var(--parasol-radius-2);
		background: var(--pw-tile, var(--parasol-tint-hover));
		box-shadow: 0 0 0 var(--parasol-space-1) var(--pw-tile, var(--parasol-tint-hover));
		color: var(--pw-tile-ink, var(--muted-foreground));
	}
	/* An emoji with a background picked for it (the picker's Background) sits on that tint's tile. */
	.pw-nav :global(.pw-row > .parasol-sidebar-icon[data-icon-type='emoji']) {
		border-radius: var(--parasol-radius-2);
		background: var(--pw-tile, transparent);
		box-shadow: 0 0 0 var(--parasol-space-1) var(--pw-tile, transparent);
	}
	/* A note's or a file's row in the tree: a plain icon, no tile (the folders' tiles mark the folders). */
	.pw-nav :global(.pw-row.pw-leaf > .parasol-sidebar-icon) {
		color: var(--muted-foreground);
	}
	/* A folder a note is dragged over: ringed, as the tree's own drop inside. */
	.pw-nav :global(.pw-row.pw-drop) {
		background: var(--parasol-tint-hover);
		box-shadow: inset 0 0 0 1.5px var(--primary);
	}
</style>
