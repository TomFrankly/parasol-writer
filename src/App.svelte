<!--
  Parasol Writer's window, laid out as the kit's Notes demo: the sidebar (opened folders and their
  folders, then tags), the notes in the picked folder, the open note, and a side pane with tabs.
  Every command is an action in the kit's registry, so keys, the command bar (⌘K), menus and
  buttons all run the same thing.
-->
<script lang="ts">
	import { onMount, tick } from 'svelte'
	import { CommandPalette, DesktopShell, DockPane, EmptyState, ListPane, Sidebar, SidebarItem, SidebarSection, type ShellTip, type SidebarMode } from '@parasolui/ui/desktop'
	import { Toaster } from '@parasolui/ui/toast'
	import { ActionRegistry, bindingKeys, hostPlatform, type Item } from '@parasolui/ui/actions'
	import { createTheme, themeAction } from '@parasolui/ui/theme'
	import { createLook } from '@parasolui/ui/look'
	import { ThemeMenu, type ThemePickerPage } from '@parasolui/ui/theme-picker'
	import { settingsActions } from '@parasolui/ui/desktop'
	import Settings, { SETTINGS_PAGES } from './Settings.svelte'
	import Welcome from './Welcome.svelte'
	import FolderNav from './panes/FolderNav.svelte'
	import NotesPane from './panes/NotesPane.svelte'
	import { toaster } from './toaster'
	import { LOOK_KEY, THEME } from './theme-options'
	import { Workspace, type FileStep, type Note } from './lib/workspace/workspace.svelte'
	import { closeRoot, openFolder, openPrivate, restoreRoots, unlockRoot } from './lib/workspace/roots'
	import { canPickFolders } from './lib/fs/handle-fs'

	const theme = createTheme(THEME)
	const look = createLook({ key: LOOK_KEY, theme })
	const mac = hostPlatform() === 'mac'

	const ws = new Workspace()
	let started = $state(false)
	onMount(() => {
		void restoreRoots(ws).then(() => (started = true))
		// Changes made in other apps show when the window comes back.
		const back = (): void => {
			if (document.visibilityState === 'visible' && ws.roots.length) void ws.refresh()
		}
		window.addEventListener('focus', back)
		document.addEventListener('visibilitychange', back)
		return () => {
			window.removeEventListener('focus', back)
			document.removeEventListener('visibilitychange', back)
		}
	})

	// The shell.
	let sidebarMode = $state<SidebarMode>('open')
	let notesOpen = $state(true)
	let sideOpen = $state(true)
	let paletteOpen = $state(false)
	let paletteAt = $state<string | null>(null)
	let settingsOpen = $state(false)
	let settingsPage = $state<string | null>(null)
	let themeOpen = $state(false)
	let themePage = $state<ThemePickerPage>('themes')
	let renaming = $state<string | null>(null)
	let noteList = $state<ListPane<Note> | null>(null)
	let root = $state<HTMLElement | null>(null)

	const note = $derived(ws.notes.find((n) => n.id === ws.note) ?? null)
	const folder = $derived(ws.folders.find((f) => f.id === ws.folder) ?? null)
	const writable = (id: string | null | undefined) => !!id && !!ws.rootOf(id)?.fs

	/** Runs a file action, says what went wrong if it fails, and offers Undo for what it did. */
	async function act(what: () => Promise<{ step: FileStep; message: string } | null>) {
		try {
			const done = await what()
			if (!done) return
			const { step, message } = done
			toaster.success(message, { action: { label: 'Undo', undo: true, onClick: () => void ws.undoStep(step).catch((e) => toaster.error(String(e.message ?? e))) } })
		} catch (e) {
			toaster.error((e as Error).message ?? String(e))
		}
	}

	// Folders.
	function pickFolder(id: string, fromKeys = false) {
		ws.pickFolder(id)
		if (fromKeys) void tick().then(() => noteList?.focus())
	}
	function pickTag(id: string, fromKeys = false) {
		ws.pickTag(id)
		if (fromKeys) void tick().then(() => noteList?.focus())
	}
	async function newFolder(parent = ws.folder) {
		if (!parent || !writable(parent)) return
		try {
			const { id } = await ws.newFolder(parent)
			sidebarMode = 'open'
			renaming = id
		} catch (e) {
			toaster.error((e as Error).message)
		}
	}
	const renameFolder = (id: string, name: string) => act(async () => {
		const r = await ws.renameFolder(id, name)
		return r && { step: r.step, message: `Renamed to ${name}` }
	})
	const moveFolder = (id: string, into: string) => act(async () => {
		const r = await ws.moveInto(id, into, 'folder')
		return r && { step: r.step, message: `Moved to ${ws.folders.find((f) => f.id === into)?.name}` }
	})
	const trashFolder = (id: string) => act(async () => {
		const name = ws.folders.find((f) => f.id === id)?.name
		return { step: await ws.trash(id, 'folder'), message: `Moved ${name} to the trash` }
	})

	// Notes.
	async function newNote() {
		const at = ws.folder
		if (!at || ws.tag || !writable(at)) return
		try {
			const { id } = await ws.newNote(at)
			ws.note = id
		} catch (e) {
			toaster.error((e as Error).message)
		}
	}
	const moveNote = (id: string, into: string) => act(async () => {
		const r = await ws.moveInto(id, into, 'note')
		return r && { step: r.step, message: `Moved to ${ws.folders.find((f) => f.id === into)?.name}` }
	})
	const trashNote = (id: string) => act(async () => {
		const title = ws.notes.find((n) => n.id === id)?.title
		return { step: await ws.trash(id, 'note'), message: `Moved ${title || 'Untitled'} to the trash` }
	})
	function openNote(_id: string, fromKeys: boolean) {
		if (fromKeys) root?.querySelector<HTMLElement>('[data-testid="page"] [contenteditable]')?.focus()
	}

	// Roots.
	async function addFolder() {
		if (!canPickFolders()) {
			toaster.error('This browser can’t open folders. Use Chrome or Edge.')
			return
		}
		await openFolder(ws)
	}
	async function unlock(id: string) {
		if (!(await unlockRoot(ws, id))) toaster.error('Parasol Writer needs leave to edit that folder.')
	}

	// Every command, once.
	const commands = new ActionRegistry().register(
		{ id: 'app.palette', label: 'Search commands', group: 'App', keys: ['Mod+K'], hidden: true, inFields: true, run: () => ((paletteAt = null), (paletteOpen = !paletteOpen)) },
		{ id: 'note.new', label: 'New Note', group: 'Notes', icon: 'lucide:file-plus', keys: ['Mod+Alt+N'], inFields: true, enabled: () => !!folder && !ws.tag && writable(ws.folder), run: () => void newNote() },
		{
			id: 'note.open',
			label: 'Open Note…',
			group: 'Notes',
			icon: 'lucide:file-text',
			keys: ['Mod+P'],
			inFields: true,
			aliases: ['search notes', 'find note', 'go to note', 'quick open'],
			page: (): Item[] =>
				[...ws.notes]
					.sort((a, b) => b.modified - a.modified)
					.map((n) => ({ id: n.id, label: n.title || 'Untitled', icon: 'lucide:file-text', hint: ws.pathTo(n.folder).map((f) => f.name).join(' › '), current: n.id === ws.note, run: () => goToNote(n.id) })),
			run: () => ((paletteAt = 'note.open'), (paletteOpen = true)),
		},
		{
			id: 'note.move',
			label: 'Move to…',
			group: 'Notes',
			icon: 'lucide:folder-input',
			aliases: ['move note'],
			enabled: () => !!note && writable(note.id),
			page: (): Item[] =>
				ws.folders
					.filter((f) => note && f.root === note.root && f.id !== note.folder)
					.map((f) => ({ id: f.id, label: f.name, icon: 'lucide:folder', hint: ws.pathTo(f.parent).map((x) => x.name).join(' › '), run: () => note && void moveNote(note.id, f.id) })),
			pageSearched: false,
			run: () => ((paletteAt = 'note.move'), (paletteOpen = true)),
		},
		{ id: 'note.delete', label: 'Move Note to Trash', group: 'Notes', icon: 'lucide:trash-2', noRecent: true, enabled: () => !!note && writable(note.id), run: () => note && void trashNote(note.id) },
		{ id: 'folder.new', label: 'New Folder', group: 'Folders', icon: 'lucide:folder-plus', keys: ['Mod+Alt+Shift+N'], inFields: true, enabled: () => writable(ws.folder), run: () => void newFolder() },
		{ id: 'folder.open', label: 'Open Folder…', group: 'Folders', icon: 'lucide:folder-input', keys: ['Mod+O'], inFields: true, enabled: canPickFolders, run: () => void addFolder() },
		{ id: 'folder.private', label: 'Keep Notes in This Browser', group: 'Folders', icon: 'lucide:database', enabled: () => !ws.roots.some((r) => r.kind === 'private'), run: () => void openPrivate(ws) },
		{ id: 'folder.rename', label: 'Rename Folder', group: 'Folders', icon: 'lucide:pencil', enabled: () => !!folder && folder.parent !== null && writable(folder.id), run: () => folder && ((sidebarMode = 'open'), (renaming = folder.id)) },
		{ id: 'folder.delete', label: 'Move Folder to Trash', group: 'Folders', icon: 'lucide:trash-2', noRecent: true, enabled: () => !!folder && folder.parent !== null && writable(folder.id), run: () => folder && void trashFolder(folder.id) },
		{
			id: 'folder.go',
			label: 'Go to Folder…',
			group: 'Folders',
			icon: 'lucide:folder',
			page: (): Item[] => ws.folders.map((f) => ({ id: f.id, label: f.name, icon: 'lucide:folder', hint: ws.pathTo(f.parent).map((x) => x.name).join(' › '), current: f.id === ws.folder, run: () => goToFolder(f.id) })),
			run: () => ((paletteAt = 'folder.go'), (paletteOpen = true)),
		},
		{
			id: 'tag.go',
			label: 'Go to Tag…',
			group: 'Tags',
			icon: 'lucide:hash',
			enabled: () => ws.tags.length > 0,
			page: (): Item[] => ws.tags.map((t) => ({ id: t.id, label: t.label, icon: 'lucide:hash', current: t.id === ws.tag, run: () => pickTag(t.id) })),
			run: () => ((paletteAt = 'tag.go'), (paletteOpen = true)),
		},
		{
			id: 'view.sidebar',
			label: 'Collapse or Expand Sidebar',
			labelNow: () => (sidebarMode === 'open' ? 'Collapse Sidebar' : 'Expand Sidebar'),
			group: 'View',
			icon: 'lucide:panel-left',
			keys: ['Mod+\\'],
			inFields: true,
			run: () => (sidebarMode = sidebarMode === 'open' ? 'rail' : 'open'),
		},
		{ id: 'view.notes', label: 'Show or Hide Notes List', labelNow: () => (notesOpen ? 'Hide Notes List' : 'Show Notes List'), group: 'View', icon: 'lucide:panel-left', keys: ['Mod+Alt+\\'], inFields: true, run: () => (notesOpen = !notesOpen) },
		{ id: 'view.side', label: 'Show or Hide Side Pane', labelNow: () => (sideOpen ? 'Hide Side Pane' : 'Show Side Pane'), group: 'View', icon: 'lucide:panel-right', keys: ['Mod+Shift+\\'], inFields: true, run: () => (sideOpen = !sideOpen) },
		{ id: 'app.settings', label: 'Settings', group: 'App', icon: 'lucide:settings', keys: ['Mod+,'], inFields: true, run: () => openSettings() },
		...settingsActions(SETTINGS_PAGES, (id) => openSettings(id)),
		themeAction(theme, () => ((paletteAt = 'theme.set'), (paletteOpen = true))),
	)
	function tip(id: string): ShellTip {
		const key = commands.get(id)?.keys?.[0]
		return { text: commands.labelOf(id), keys: key ? bindingKeys(key, mac) : undefined }
	}
	function openSettings(page: string | null = null) {
		settingsPage = page
		settingsOpen = true
	}
	function customizeLook() {
		settingsOpen = false
		themePage = 'look'
		themeOpen = true
	}
	function goToFolder(id: string) {
		for (const f of ws.pathTo(id).slice(0, -1)) ws.setOpen(f.id, true)
		pickFolder(id)
	}
	function goToNote(id: string) {
		const n = ws.notes.find((x) => x.id === id)
		if (!n) return
		if (!(ws.tag && n.tags.some((t) => t.toLowerCase() === ws.tag))) ws.pickFolder(n.folder)
		ws.note = n.id
	}

	const empty = $derived(started && ws.roots.length === 0)
	const searchTip = { text: 'Search commands and notes', keys: bindingKeys('Mod+K', mac) }
	const settingsTip = { text: 'Settings', keys: bindingKeys('Mod+,', mac) }
</script>

<svelte:window onkeydown={(e) => commands.handleKey(e)} />

<div class="contents" bind:this={root}>
	<DesktopShell fill="window">
		{#snippet sidebar()}
			{#if !empty}
				<Sidebar title="Parasol Writer" bind:mode={sidebarMode} footer={foot} minWidth={180} maxWidth={360}>
					<FolderNav
						{ws}
						rail={sidebarMode !== 'open'}
						bind:renaming
						onpick={pickFolder}
						ontag={pickTag}
						onnewfolder={(id) => void newFolder(id)}
						onrename={renameFolder}
						ondelete={trashFolder}
						onmove={moveFolder}
						ondropnote={moveNote}
						onclose={(id) => void closeRoot(ws, id)}
						onunlock={(id) => void unlock(id)}
						onopenfolder={() => void addFolder()}
					/>
				</Sidebar>
			{/if}
		{/snippet}
		{#snippet overlay()}
			<Toaster {toaster} undoKey />
			<Settings bind:open={settingsOpen} bind:page={settingsPage} {theme} {look} oncustomize={customizeLook} />
			<CommandPalette actions={commands} bind:open={paletteOpen} bind:at={paletteAt} placeholder="Search commands and notes" remember="parasol-writer:palette" />
		{/snippet}
		<div class="flex min-h-0 min-w-0 flex-1">
			{#if !started}
				<!-- Reading the folders: nothing, rather than the welcome screen for a moment. -->
			{:else if empty}
				<Welcome onfolder={() => void addFolder()} onprivate={() => void openPrivate(ws)} />
			{:else}
				<DockPane side="start" bind:open={notesOpen} defaultSize={280} min={220} max={420} room={320} label="Notes width">
					<NotesPane {ws} bind:list={noteList} newTip={tip('note.new')} onnew={() => void newNote()} onopen={openNote} ondelete={trashNote} onmove={moveNote} />
				</DockPane>
				<main class="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="page">
					<EmptyState icon="lucide:file-text" title={note ? note.title || 'Untitled' : 'No note selected'} />
				</main>
			{/if}
		</div>
	</DesktopShell>
</div>

{#snippet foot()}
	<SidebarSection>
		<SidebarItem icon="lucide:search" label="Search" title={searchTip} push={false} onclick={() => commands.run('app.palette')} data-testid="search" />
		<SidebarItem icon="lucide:settings" label="Settings" title={settingsTip} push={false} onclick={() => openSettings()} data-testid="settings" />
		<ThemeMenu {theme} {look} bind:open={themeOpen} bind:page={themePage} side="right" align="end">
			{#snippet trigger(props)}<SidebarItem {...props} icon="lucide:palette" label="Theme" />{/snippet}
		</ThemeMenu>
	</SidebarSection>
{/snippet}
