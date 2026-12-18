<!--
  The sidebar's rows: All Notes and Bookmarks, then each opened folder (a root) and the folders inside it as a tree, then the
  tags. Folders drag onto each other (the kit's sidebarTree); notes drag onto folders from the
  notes list. A picked folder the browser hasn't let us write yet shows a lock: a click asks again.
  With Show Notes on (Settings › General, or the Folders heading's ⋯ menu) each folder's notes and
  files sit under it, as Obsidian's and VS Code's file trees have them: a folder opens in place and a
  note opens from its row.
  The folders are a TreeList: one flat list that draws only the rows near the screen, so a folder of
  thousands of files costs what a screen of rows does. Its keys and its reveal go by the rows, not
  the page, since most rows aren't in it.
-->
<script lang="ts">
	import { tick, untrack } from 'svelte'
	import { SidebarItem, SidebarSection, TreeList, sidebarTree, treeKeyTarget, type TreeDropZone, type TreeListRow, type TreeListRowProps } from '@parasolui/ui/desktop'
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
	import { KIND_ICON, type Attachment, type Attachments } from '../lib/workspace/attachments.svelte'
	import * as Dialog from '@parasolui/ui/dialog'
	import { keepScroll } from '../lib/workspace/tree-memory.svelte'
	import { copyAttachmentLink } from '../lib/editor/attachment-links'
	import { toaster } from '../toaster'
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
		noteActions,
		files,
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
		/** A tree note's menu, as the notes list's: Open in New Tab (not on a phone), Rename, Duplicate, Move to, Move to Trash. */
		noteActions?: {
			opennew?: (id: string) => void
			rename: (id: string, title: string) => void
			duplicate: (id: string) => void
			move: (id: string, folderId: string) => void
			trash: (id: string) => void
			/** A file's Open in New Tab. */
			opennewfile?: (file: Attachment) => void
		}
		/** A tree file's Download and Delete. */
		files?: Attachments
	} = $props()

	const s = appSettings.current
	/** Notes (and files) show in the tree, under their folders. Not in a rail. */
	const showNotes = $derived(!!treeFiles && s.treeNotes && !rail)
	const order = $derived({ notes: showNotes, files: s.treeFiles, sort: s.treeSort, foldersFirst: s.foldersFirst })
	const asFolder = (f: Folder): TreeEntry => ({ kind: 'folder', id: f.id, name: f.name, folder: f })
	const entriesOf = (id: string): TreeEntry[] => (treeFiles ? treeFiles.entries(id, order) : ws.foldersIn(id).map(asFolder))
	const hasEntries = (id: string) => (treeFiles ? treeFiles.has(id, order) : ws.folders.some((f) => f.parent === id))
	const rootEntries = $derived(treeFiles ? treeFiles.roots() : ws.foldersIn(null).map(asFolder))
	/** The tree's list: its rows as they show, and its reveal. */
	let list = $state<{ rows(): readonly TreeListRow<TreeEntry>[]; reveal(key: string, opts?: { focus?: boolean }): Promise<boolean> } | null>(null)
	/** Focus to a row: a tree row may not be drawn (the list scrolls to it first), the others are in the page. */
	async function focusRow(id: string | null) {
		if (!id) return
		if (!(await list?.reveal(id, { focus: true }))) row(id)?.focus()
	}
	/** The open note's folders open, so its row shows (as VS Code's tree follows the open file). */
	// Only as the open note changes: a folder closed by hand stays closed, and the note a reload
	// opens again leaves the folders as they were kept (tree-memory).
	let followed: string | null = null
	let restored = false
	$effect(() => {
		const id = ws.note
		const was = followed
		followed = id
		if (!id || was === id) return
		// The first note is the one a reload opens again (or the first opened): its folders stay as kept.
		if (!restored) return void (restored = true)
		if (!showNotes) return
		untrack(() => {
			const n = ws.notes.find((x) => x.id === id)
			if (n) for (const f of ws.pathTo(n.folder)) if (!ws.open[f.id]) ws.setOpen(f.id, true)
		})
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
		await focusRow(n.id)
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
		void tick().then(() => focusRow(id))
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
		const node = (e.currentTarget as HTMLElement).dataset.treeNode ?? ''
		// A row of the folder tree: the TreeList walks its rows (most aren't in the page). Only ↑ on its
		// first row and ↓ on its last go on to the rows around it, here.
		const rows = list?.rows() ?? []
		const inTree = rows.length > 0 && !node.startsWith('special:') && !tagId
		const leaves = inTree && ((rows[0].key === node && (e.key === 'ArrowUp' || e.key === 'Home')) || (rows[rows.length - 1].key === node && (e.key === 'ArrowDown' || e.key === 'End')))
		const to = inTree && !leaves ? null : treeKeyTarget([...(box?.querySelectorAll<HTMLElement>('[data-tree-node]') ?? [])], e.currentTarget as HTMLElement, e.key)
		if (to) {
			e.preventDefault()
			to.focus()
			to.scrollIntoView({ block: 'nearest' })
			return
		}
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
			} else if (e.key === 'F2' && noteActions && ws.notes.some((n) => n.id === id) && writable(id)) {
				e.preventDefault()
				renamingNote = id
			}
			return
		}
		// → opens a closed folder and ← closes it or steps out (the row's and the list's own). → on an
		// open or empty folder shows its notes list; with the notes in the tree it steps in.
		if (e.key === 'ArrowRight' && !showNotes && !(hasEntries(f.id) && !ws.open[f.id])) (e.preventDefault(), onpick(f.id, true))
		else if (e.key === 'F2' && f.parent) (e.preventDefault(), (renaming = f.id))
	}

	async function renamed(id: string, text: string | null) {
		renaming = null
		if (text) onrename(id, text)
		await tick()
		await focusRow(id)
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

	// A note's or a file's row has the notes list's menu (right-click, a long press, or its ⋯).
	const menuNote = $derived(showNotes ? ws.notes.find((n) => n.id === folderMenuFor) : undefined)
	const menuFile = $derived(showNotes && typeof folderMenuFor === 'string' ? treeFiles?.file(folderMenuFor) : null)
	const writable = (id: string) => !!ws.rootOf(id)?.fs
	const placeOf = (id: string) => ws.pathTo(id).map((f) => f.name).join(' › ')
	/** The note whose title is being typed in its row (Rename, F2). */
	let renamingNote = $state<string | null>(null)
	async function noteRenamed(id: string, text: string | null) {
		renamingNote = null
		const t = text?.trim()
		const was = ws.notes.find((n) => n.id === id)
		if (t && t !== was?.title) noteActions?.rename(id, t)
		// A renamed note's file moves, and its id with it: focus goes back to its row once it shows.
		for (let i = 0; i < 20; i++) {
			await tick()
			const now = ws.notes.find((n) => n.id === id) ?? (t ? ws.notes.find((n) => n.folder === was?.folder && n.title === t) : undefined)
			if (now && (await list?.reveal(now.id, { focus: true }))) return
			await new Promise((go) => setTimeout(go, 50))
		}
	}
	async function copyLink(a: Attachment) {
		try {
			await copyAttachmentLink(a)
			toaster.success('Link copied')
		} catch (e) {
			toaster.error(`Couldn’t copy the link: ${(e as Error).message}`)
		}
	}
	/** The file asked about before it's deleted. */
	let deleting = $state<Attachment | null>(null)
	let deleteError = $state<string | null>(null)
	async function deleteFile() {
		const a = deleting
		if (!a || !files) return
		try {
			await files.remove(a)
			treeFiles?.forget(a.id)
			deleting = null
		} catch (e) {
			deleteError = (e as Error).message
		}
	}
</script>

<div class="pw-nav" bind:this={box} {@attach keepScroll(() => ws.ready)}>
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
				<TreeList
					bind:this={list}
					roots={rootEntries}
					nodeKey={(e) => e.id}
					childrenOf={(e) => (e.kind === 'folder' ? entriesOf(e.id) : undefined)}
					hasChildren={(e) => e.kind === 'folder' && hasEntries(e.id)}
					expanded={(e) => !!ws.open[e.id]}
					onexpand={(r, open) => ws.setOpen(r.key, open)}
					label={(e) => e.name}
					pins={[renaming, renamingNote]}
					{rail}
				>
					{#snippet row(r, tp)}{@render entry(r, tp)}{/snippet}
				</TreeList>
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
					<!-- A database workspace's vault is the workspace: it isn't closed, only switched away from. -->
					{#if targetRoot.kind !== 'database'}
						<ContextMenu.Separator />
						<ContextMenu.Item onSelect={() => onclose(targetRoot.id)}><ParasolIcon name="lucide:x" />Close Folder</ContextMenu.Item>
					{/if}
				{/if}
			{:else if menuNote && noteActions}
				{@const n = menuNote}
				{@const moves = ws.folders.filter((f) => f.root === n.root && f.id !== n.folder)}
				{#if noteActions.opennew}
					<ContextMenu.Item onSelect={() => noteActions.opennew?.(n.id)} data-testid="tree-note-menu-new-tab"><ParasolIcon name="lucide:app-window" />Open in New Tab</ContextMenu.Item>
					<ContextMenu.Separator />
				{/if}
				<ContextMenu.Item onSelect={() => bookmarks.toggle(n.id)} data-testid="tree-note-menu-bookmark"><ParasolIcon name={bookmarks.has(n.id) ? 'lucide:bookmark-minus' : 'lucide:bookmark'} />{bookmarks.has(n.id) ? 'Remove Bookmark' : 'Bookmark'}</ContextMenu.Item>
				<ContextMenu.Item disabled={!writable(n.id)} onSelect={() => (renamingNote = n.id)} data-testid="tree-note-menu-rename"><ParasolIcon name="lucide:pencil" />Rename<ContextMenu.Shortcut keys="F2" /></ContextMenu.Item>
				<ContextMenu.Item disabled={!writable(n.id)} onSelect={() => noteActions.duplicate(n.id)} data-testid="tree-note-menu-duplicate"><ParasolIcon name="lucide:copy" />Duplicate</ContextMenu.Item>
				<ContextMenu.Separator />
				<DropdownMenu.Sub>
					<DropdownMenu.SubTrigger disabled={!moves.length}><ParasolIcon name="lucide:folder-input" />Move to</DropdownMenu.SubTrigger>
					<DropdownMenu.SubContent class="min-w-48">
						{#each moves as f (f.id)}
							<DropdownMenu.Item onSelect={() => noteActions.move(n.id, f.id)}><ParasolIcon name="lucide:folder" /><DropdownMenu.ItemText text={placeOf(f.id)} /></DropdownMenu.Item>
						{/each}
					</DropdownMenu.SubContent>
				</DropdownMenu.Sub>
				<ContextMenu.Separator />
				<ContextMenu.Item onSelect={() => noteActions.trash(n.id)} data-testid="tree-note-menu-delete"><ParasolIcon name="lucide:trash-2" />Move to Trash</ContextMenu.Item>
			{:else if menuFile}
				{@const f = menuFile}
				{#if noteActions?.opennewfile}
					<ContextMenu.Item onSelect={() => noteActions.opennewfile?.(f)} data-testid="tree-file-menu-new-tab"><ParasolIcon name="lucide:app-window" />Open in New Tab</ContextMenu.Item>
				{/if}
				<ContextMenu.Item onSelect={() => void copyLink(f)} data-testid="tree-file-menu-copy-link"><ParasolIcon name="lucide:link" />Copy Link</ContextMenu.Item>
				{#if files}
					<ContextMenu.Item onSelect={() => void files.download(f)} data-testid="tree-file-menu-download"><ParasolIcon name="lucide:download" />Download</ContextMenu.Item>
					<ContextMenu.Separator />
					<ContextMenu.Item variant="destructive" disabled={!writable(f.id)} onSelect={() => ((deleteError = null), (deleting = f))} data-testid="tree-file-menu-delete"><ParasolIcon name="lucide:trash-2" />Delete…</ContextMenu.Item>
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

<Dialog.Root bind:open={() => !!deleting, (v) => !v && (deleting = null)}>
	<Dialog.Content placement="card" variant="confirm" showCloseButton={false} growCard={false} data-testid="tree-file-delete-confirm">
		<Dialog.Title>Delete “{deleting?.name}”?</Dialog.Title>
		<Dialog.Description>{deleteError ?? 'It’s deleted from its folder on this device. This can’t be undone.'}</Dialog.Description>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (deleting = null)}>Cancel</Button>
			<Dialog.Action destructive onclick={() => void deleteFile()} data-testid="tree-file-delete-go">Delete</Dialog.Action>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

{#snippet tree(f: Folder, r: TreeListRow<TreeEntry>, tp: TreeListRowProps)}
	{#if renaming === f.id}
		<li style:margin-inline-start="calc({tp.level ?? 0} * var(--parasol-space-3))">
			<InlineEdit editing value={f.name} label="Folder name" placeholder="New Folder" fieldClass="m-0 h-8 w-full px-2 py-0" oncommit={(text) => renamed(f.id, text)} oncancel={() => renamed(f.id, null)} data-testid="folder-rename" />
		</li>
	{:else}
		{@const locked = f.parent === null && !ws.roots.find((x) => x.id === f.root)?.fs}
		<ContextMenu.Trigger value={f.id}>
			{#snippet child({ props })}
				{@const rowProps = {
					...tp,
					...props,
					icon: iconOf(f),
					label: f.name,
					active: !showNotes && ws.folder === f.id && ws.inFolder,
					style: tileStyle(iconOf(f)),
					class: `pw-row${dropOn === f.id ? ' pw-drop' : ''}${f.parent === null ? ' pw-root' : ''}`,
					onclick: (e: MouseEvent) => (locked ? onunlock(f.root) : (showNotes && r.expandable && ws.setOpen(f.id, !ws.open[f.id]), onpick(f.id, e.detail === 0))),
					onkeydown: (e: KeyboardEvent) => (props.onkeydown(e), keys(e, f)),
					ondragover: (e: DragEvent) => noteOver(e, f),
					ondragleave: (): void => {
						if (dropOn === f.id) dropOn = null
					},
					ondrop: (e: DragEvent) => noteDrop(e, f),
					// On a phone a folder with its notes in the tree opens in place: no screen of its own.
					push: !showNotes,
					'data-testid': f.parent === null ? 'root-folder' : 'folder',
				}}
				<SidebarItem {...rowProps}>
					{#snippet menu()}<ContextMenu.Grip label="Folder menu" icon="lucide:ellipsis" value={f.id} />{/snippet}
				</SidebarItem>
			{/snippet}
		</ContextMenu.Trigger>
	{/if}
{/snippet}

{#snippet entry(r: TreeListRow<TreeEntry>, tp: TreeListRowProps)}
	{@const e = r.node}
	{#if e.kind === 'folder'}
		{@render tree(e.folder, r, tp)}
	{:else}
		{@const icon = e.kind === 'file' ? KIND_ICON[e.file.kind] : 'lucide:file-text'}
		{#if renamingNote === e.id}
			<li style:margin-inline-start="calc({tp.level ?? 0} * var(--parasol-space-3))">
				<InlineEdit editing value={e.name} label="Note title" placeholder="Untitled" fieldClass="m-0 h-8 w-full px-2 py-0" oncommit={(text) => noteRenamed(e.id, text)} oncancel={() => noteRenamed(e.id, null)} data-testid="tree-note-rename" />
			</li>
		{:else}
			{@const label = e.kind === 'file' ? 'Attachment menu' : 'Note menu'}
			<ContextMenu.Trigger value={e.id}>
				{#snippet child({ props })}
					<SidebarItem
						{...tp}
						{...props}
						{icon}
						label={e.name}
						active={e.kind === 'file' ? openFile === e.id : !openFile && ws.note === e.id}
						class="pw-row pw-leaf{e.kind === 'file' ? ' pw-file' : ''}"
						onclick={(ev: MouseEvent) => (e.kind === 'file' ? onopenfile?.(e.file) : onopennote?.(e.id, ev.detail === 0))}
						onkeydown={(ev: KeyboardEvent) => (props.onkeydown(ev), keys(ev, null))}
						data-testid={e.kind === 'file' ? 'tree-file' : 'tree-note'}
					>
						{#snippet menu()}<ContextMenu.Grip {label} icon="lucide:ellipsis" value={e.id} />{/snippet}
					</SidebarItem>
				{/snippet}
			</ContextMenu.Trigger>
		{/if}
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
