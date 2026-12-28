<!--
  Parasol Writer's window, laid out as the kit's Notes demo: the sidebar (opened folders and their
  folders, then tags), the notes in the picked folder, the open note, and a side pane with tabs.
  Every command is an action in the kit's registry, so keys, the command bar (⌘K), menus and
  buttons all run the same thing.
-->
<script lang="ts">
	import { warmUp } from './lib/warm-up'
	import { isNativeApp, themeFollowsSystem } from './lib/native'
	import { firstScreenDrawn, holdPictureRoom, noteScroller, pictureSizes, picturesIn, whenNoteDrawn } from './lib/launch'
	import { packNote, readFirstScreen, sameNote, writeFirstScreen, type FirstNote } from './lib/first-screen'
	import StartNote from './panes/blocks/StartNote.svelte'
	import PhoneHome, { type Capture, type HomeList } from './panes/phone/PhoneHome.svelte'
	import PhoneBrowse from './panes/phone/PhoneBrowse.svelte'
	import PhoneBar from './panes/phone/PhoneBar.svelte'
	import PhoneTitle from './panes/phone/PhoneTitle.svelte'
	import PhoneBack from './panes/phone/PhoneBack.svelte'
	import PhoneSearch from './panes/phone/PhoneSearch.svelte'
	import FolderPicker from './panes/phone/FolderPicker.svelte'
	import { addNote, phoneHome, voiceNote } from './lib/phone/capture.svelte'
	import { BACK_TO_NOTE_MS, blockTexts, captureTitle, startsOn, type CaptureKind } from './lib/phone/home'
	import { mayRaiseKeyboard, pickOnCard } from './lib/phone/native-cards'
	import { rowEditors } from './lib/blocks/page-editing'
	import { recorder } from './lib/recorder/recorder.svelte'
	import { hasRow } from '@parasolui/views/core'
	import { onMount, tick, untrack } from 'svelte'
	import type { PageEditorHandle, SectionStep } from '@parasolui/editor'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { persisted } from '@parasolui/ui/persisted'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import { viewport } from '@parasolui/ui/viewport'
	import { Breadcrumbs, DesktopShell, DockPane, EmptyState, ListPane, MasterDetail, shellTooltip, Sidebar, SidebarItem, SidebarSection, SidebarToggle, type ShellTip, type SidebarButton, type SidebarMode } from '@parasolui/ui/desktop'
	import { Toaster } from '@parasolui/ui/toast'
	import { ActionRegistry, bindingKeys, hostPlatform, type Item } from '@parasolui/ui/actions'
	import { createTheme, themeAction } from '@parasolui/ui/theme'
	import { LOOK_DEFAULT, createLook } from '@parasolui/ui/look'
	import { ThemeMenu, type ThemePickerPage } from '@parasolui/ui/theme-picker'
	import { settingsActions } from '@parasolui/ui/desktop'
	import { SETTINGS_PAGES } from './settings-pages'
	import Welcome from './Welcome.svelte'
	import FolderNav from './panes/FolderNav.svelte'
	import NotesPane from './panes/NotesPane.svelte'
	import { toaster } from './toaster'
	import { LOOK_KEY, THEME } from './theme-options'
	import { Workspace, type FileStep, type Note, type Trashed } from './lib/workspace/workspace.svelte'
	import { PRIVATE_WINDOW, backupVault, closeRoot, deleteDatabase, inVault, isBlocks, isDatabase, isNotes, restoreBackup, onVaultChange, openFolder, openPrivate, openSession, restoreRoots, unlockRoot } from './lib/workspace/roots'
	import { canPickFolders } from './lib/fs/handle-fs'
	import { baseName } from './lib/fs/types'
	import NotePage from './NotePage.svelte'
	import SidePane from './panes/SidePane.svelte'
	import AttachmentView from './panes/AttachmentView.svelte'
	import CodeFileView, { saveCodeFiles } from './panes/CodeFileView.svelte'
	import { isCodeFile, parseExtensions } from './lib/code/code-file'
	import { codeSettings } from './plugins/code/settings'
	import { fullScreen } from './lib/fullscreen.svelte'
	import { Attachments, KIND_ICON, kindOf, type Attachment, type ListItem } from './lib/workspace/attachments.svelte'
	import { FloatingTimer, FocusExitButton, TextMenu, pageDesk, pageText, PaperMenu, WritingStatus, focusWindow, setPaper, writingModes, writingSetting } from '@parasolui/ui/writing'
	import type { WordCount } from '@parasolui/editor'
	import { PluginHost, type PluginApp } from './lib/plugins/plugin.svelte'
	import { BLOCK_PLUGINS, BUILT_IN, NOTES_PLUGINS } from './plugins'
	import { makeTimer, timerSetting } from './plugins/timer/timer'
	import { reading } from './lib/reading.svelte'
	import { NoteSession, type WriteReason } from './lib/editor/note-session.svelte'
	import { noteSchema } from './lib/markdown/schema'
	import { noteLinks } from './lib/editor/note-links'
	import { installUndoRouter } from '@parasolui/ui/undo'
	import type { Extension } from '@parasolui/editor'
	import { AppHistory, type Entry } from './lib/history/app-history.svelte'
	import { NoteTags } from './lib/workspace/note-tags.svelte'
	import { searchNotes } from './lib/workspace/note-search'
	import { shortDate } from './lib/dates'
	import { forgetPanes, keepPanes, takePanes } from './lib/focus-panes'
	import { folderIcon, icons } from './lib/workspace/icons.svelte'
	import { paletteHue } from './lib/palette-hues'
	import { DEV, devActions } from './dev/dev-actions'
	import { MarkupMode } from '@parasolui/markup'
	import { offline } from '@parasolui/ui/offline'
	import { clearOldOfflineCopy, onLaunchFiles } from './lib/installed-app'
	import { idOf, splitId } from './lib/workspace/workspace.svelte'
	import { appSettings } from './lib/app-settings.svelte'
	import { applySyntaxTheme } from './lib/code/syntax-themes.palette'
	import { speller } from './lib/spelling/speller.svelte'
	import TrashConfirm, { type TrashAsk } from './panes/TrashConfirm.svelte'
	import RecorderSheet from './panes/RecorderSheet.svelte'
	import CloseTemporary, { type CloseAsk } from './panes/CloseTemporary.svelte'
	import WorkspaceSwitcher from './panes/WorkspaceSwitcher.svelte'
	import WorkspaceDialog, { type WorkspaceAsk } from './panes/WorkspaceDialog.svelte'
	import { sync } from './lib/sync/sync.svelte'
	import { needsYou, syncText } from './lib/sync/words'
	import { FIRST, workspaceKey, workspaces, type WorkspaceKind } from './lib/workspace/workspaces.svelte'
	import { forgetRoot, savedRoots, type SavedRoot } from './lib/fs/handles-db'
	import PageTree from './panes/blocks/PageTree.svelte'
	import BlockPage from './panes/blocks/BlockPage.svelte'
	import PageGroup from './panes/blocks/PageGroup.svelte'
	import NotesListPane from './panes/blocks/NotesListPane.svelte'
	import { formulaAsk } from './lib/blocks/db-source.svelte'
	import { rowClicks } from './lib/blocks/row-clicks'
	import { pageDeskUi } from './lib/blocks/desk.svelte'
	import { statusTimer } from './lib/blocks/status-timer.svelte'
	import { shownVersion } from './lib/blocks/shown-version.svelte'
	import { bookmarkRow, modeRows, pageMenu, paperRows, textRows, timerRows } from './lib/phone/page-card.svelte'
	import { NOTES_DATABASES } from './lib/blocks/features'
	import TimerMenu from './panes/TimerMenu.svelte'
	import { useWorkspaceStore } from './lib/sources/settings.svelte'
	import { refreshSources } from './picture-sources'
	import { blocksOf } from './lib/blocks/page-store'
	import { BOOKMARKS, TAG, blockTree, rowOf } from './lib/blocks/block-tree.svelte'
	import { movedInOrders } from './lib/workspace/note-sort.svelte'
	import * as Dialog from '@parasolui/ui/dialog'
	import * as ContextMenu from '@parasolui/ui/context-menu'
	import type { ContextMenuOpen } from '@parasolui/ui/context-menu'
	import * as Drawer from '@parasolui/ui/drawer'
	import { bookmarks } from './lib/workspace/bookmarks.svelte'
	import { spelling } from './lib/spelling/spell-extension'
	import { textItems } from './lib/blocks/page-editing'
	import { exportAllNow, exportFolderNow, exportNoteNow, importNow, warnTemporary } from './lib/export/transfer'
	import { deliver } from './lib/export/export'
	import { backups } from './lib/backup/backups.svelte'
	import { canAddToHomeScreen, showInstallHint } from './lib/install-hint'
	import { tooltips } from '@parasolui/ui/tooltip'
	import { setMotion } from '@parasolui/ui/motion'
	import { DocGroups } from '@parasolui/ui/tab-strip'
	import type { IconName } from '@parasolui/ui/icon'
	import { NoteViews, type NoteView } from './lib/editor/note-views.svelte'
	import { followListSearch } from './lib/workspace/search-marks.svelte'
	import { TreeFiles } from './lib/workspace/tree-files.svelte'
	import { keepOpenFolders } from './lib/workspace/tree-memory.svelte'
	import { deskReady } from './lib/editor/desk-ready'
	import { NoteNav } from './lib/workspace/note-nav.svelte'
	import { printPage } from '@parasolui/ui/print'
	import CompareView from './panes/CompareView.svelte'
	import type { CompareMode } from './panes/compare-mode'
	import { versionTime } from './lib/history/version-name'
	import { timeOf } from './lib/history/revisions'
	import { cornerGroups, noteOfTab, noteTabs, pruneTabs, rekeyTabs, tabKey, tabOf } from './lib/workspace/tabs.svelte'

	const theme = createTheme(THEME)
	// The phone app's window follows the phone's Light or Dark setting while the theme is System (lib/native.ts).
	$effect.pre(() => themeFollowsSystem((theme.trying ?? theme.choice) === 'system'))
	// A first visit's look: Inset, with glass on menus, popovers, the command bar and dialogs.
	const look = createLook({ key: LOOK_KEY, theme, fallback: { ...LOOK_DEFAULT, layout: 'inset', panels: 'glass', panelsOn: 'menus' } })
	const mac = hostPlatform() === 'mac'

	const ws = new Workspace()
	keepOpenFolders(ws)
	// Settings › General.
	const app = appSettings.current
	$effect.pre(() => {
		ws.subfolders = app.subfolders
		tooltips.enabled = app.tooltips
		setMotion(app.reduceMotion ? 'reduced' : 'full')
		applySyntaxTheme(app.syntaxTheme)
	})
	let started = $state(false)
	/** A Block Tree workspace: its page tree and pages replace the folders, notes list and note (src/panes/blocks). */
	const blocks = isBlocks()
	/** A Notes workspace: the same store, as folders of notes (New Note in place of New Page). */
	const notesShape = isNotes()
	/** The source, linked from the sidebar. */
	const REPO = 'https://github.com/TomFrankly/parasol-writer'
	const newPage = () => (notesShape ? blockTree.newNote() : void blockTree.add(null))
	let pageTrashOpen = $state(false)
	/** A database workspace whose vault didn't open (open in another tab): what its screen says. */
	let vaultError = $state<string | null>(null)
	onMount(() => (blocks ? rowClicks() : undefined))
	onMount(() => {
		const restored = (blocks ? blockTree.open().then(() => (blockTree.status === 'failed' ? blockTree.error : null)) : restoreRoots(ws)).then((err) => {
			vaultError = err
			started = true
		})
		// The first screen: the note a phone's visit starts on is already drawn from its kept copy
		// (StartNote); the database's own page takes its place once it is drawn under it.
		void restored.then(() => handOver())
		const leaving = () => (document.visibilityState === 'hidden' ? keepFirstScreen() : cameBack())
		document.addEventListener('visibilitychange', leaving)
		window.addEventListener('pagehide', keepFirstScreen)
		// Automatic backups to the folder chosen in Settings › Backups, once the vault is open.
		void restored.then(() => backups.start())
		// iPhone and iPad: how to install, once, a moment after the app opens.
		void restored.then(() => setTimeout(showInstallHint, 1500))
		// The offline copy, "A new version is ready" with Reload, and the browser's install offer. The phone app has its files with it.
		const stopOffline = isNativeApp() ? () => {} : offline.start({ toaster, beforeReload: saveEverything })
		void clearOldOfflineCopy()
		onLaunchFiles((files) => void restored.then(() => openFiles(files)))
		// Changes made in other apps show when the window comes back. Coming back fires both focus and
		// visibilitychange: one rescan at a time, and one more after it if asked for meanwhile.
		let rescanning = false
		let rescanAgain = false
		const back = (e?: Event | 'vault'): void => {
			// Another tab changed the database vault: read it again now, shown or not.
			if ((e !== 'vault' && document.visibilityState !== 'visible') || !ws.roots.length) return
			if (rescanning) return void (rescanAgain = true)
			rescanning = true
			void ws.refresh(undefined, { outside: true }).finally(() => {
				rescanning = false
				if (rescanAgain) {
					rescanAgain = false
					back('vault')
				}
			})
		}
		onVaultChange(() => back('vault'))
		window.addEventListener('focus', back)
		document.addEventListener('visibilitychange', back)
		return () => {
			document.removeEventListener('visibilitychange', leaving)
			window.removeEventListener('pagehide', keepFirstScreen)
			stopOffline()
			window.removeEventListener('focus', back)
			document.removeEventListener('visibilitychange', back)
		}
	})

	// The shell.
	// A compact window (an iPad in portrait) starts with the sidebar as a rail and the side pane shut
	// (the page gets the room; the pane's button opens it), and crossing the
	// compact breakpoint folds or opens it again; a toggle in between holds until the next crossing.
	// Whether the sidebar is folded is kept in this browser (its width by its `id`, the notes and side
	// panes' by theirs), so a reload comes back as it was left; a compact window still starts folded.
	const savedSidebar = persisted<SidebarMode>('parasol-writer:sidebar', 'open', { valid: (v) => v === 'open' || v === 'rail' || v === 'hidden' })
	// Closed or reloaded in Focus Mode: the panes as they were before it (focus-panes.ts).
	type PanesWere = { sidebar: SidebarMode; notes?: boolean; side?: boolean }
	const FOCUS_PANES = 'parasol-writer:focus-panes'
	const FOCUS_LIST = workspaceKey('parasol-writer:focus-list')
	const beforeFocus = takePanes<PanesWere>(FOCUS_PANES)
	const listBefore = takePanes<{ open: boolean }>(FOCUS_LIST)
	if (listBefore) blockTree.listOpen.current = listBefore.was.open
	let sidebarMode = $state<SidebarMode>(viewport.compact ? 'rail' : (beforeFocus?.was.sidebar ?? savedSidebar.current))
	$effect(() => {
		if (!viewport.compact) savedSidebar.current = sidebarMode
	})
	let wasCompact = viewport.compact
	$effect(() => {
		const compact = viewport.compact
		if (compact === wasCompact) return
		wasCompact = compact
		sidebarMode = compact ? 'rail' : 'open'
		sideOpen = !compact
	})
	// Undefined until their DockPanes read what was saved (open, at first).
	let notesOpen = $state<boolean | undefined>(beforeFocus?.was.notes)
	/** What slides along when the side pane opens and closes: the page's column, and what's in the bars over and under it. */
	const SIDE_SLIDES = '.dv-inner, .dv-hero, .dv-bar > *, .parasol-writing-status-row > *'
	let sideOpen = $state<boolean | undefined>(viewport.compact ? false : beforeFocus?.was.side)
	let paletteOpen = $state(false)
	let paletteAt = $state<string | null>(null)
	let settingsOpen = $state(false)
	let settingsPage = $state<string | null>(null)
	// Settings, the Teleprompter and the background picker load when first opened (their own chunks).
	let settingsSeen = $state(false)
	$effect.pre(() => void (settingsOpen && (settingsSeen = true)))
	// The command palette isn't needed to draw the first screen, so it loads (src/lazy/command-palette.ts) and
	// mounts, closed, once the first frame is out; at once if it's asked for before that. Not on its first
	// opening: a palette that mounts as it opens takes the keyboard a moment late, and the words typed
	// straight after ⌘K would go to the note.
	let paletteSeen = $state(false)
	$effect.pre(() => void (paletteOpen && (paletteSeen = true)))
	onMount(() => {
		requestAnimationFrame(() => setTimeout(() => void (paletteSeen = true), 0))
	})
	let themeOpen = $state(false)
	let themePage = $state<ThemePickerPage>('themes')
	let renaming = $state<string | null>(null)
	let noteList = $state<ListPane<ListItem> | null>(null)
	let root = $state<HTMLElement | null>(null)

	// A phone (the shell's `stack`, under 560px): one screen at a time. Home is the sidebar; a
	// folder, tag or All Notes pushes its notes over it (`pushed`); a note pushes its page over the
	// list (the kit's MasterDetail, stacked: `noteShown`). Each push is a history entry, so the
	// browser's Back and the phone's back gesture go up a level. The open note is the active tab, so
	// a wide window shows the same note, with its tabs and splits.
	let narrow = $state(false)
	// A phone's visit starts on the note that was open last. A copy of that note is kept as it
	// changes (lib/first-screen.ts), since the vault that has it isn't open yet at a start: the
	// note's screen is in front from the first frame, drawn from the copy, so the visit doesn't open
	// on home and slide to the note a moment later, or wait for the vault to show any text.
	const FIRST_SCREEN = workspaceKey('parasol-writer:first-screen')
	const storage = (): Storage | null => {
		try {
			return localStorage
		} catch {
			return null
		}
	}
	// It starts there when the app was left under five minutes ago; after that a visit starts on
	// Home (panes/phone/PhoneHome.svelte), which has a kept copy of its own for the same reason.
	const FIRST_HOME = workspaceKey('parasol-writer:first-home')
	const LEFT_AT = workspaceKey('parasol-writer:left-at')
	const startsPhone = notesShape && (window.innerWidth < 560 || viewport.handheld)
	const kept = startsPhone ? readFirstScreen(storage(), FIRST_SCREEN) : null
	const keptHome = startsPhone ? readFirstScreen(storage(), FIRST_HOME) : null
	const homeCopy = keptHome?.screen === 'home' ? keptHome.home : null
	/** When the app was last left, and whether a note was in front then ("<time> note"). */
	const leftAt = (): number | null => parseInt(storage()?.getItem(LEFT_AT) ?? '', 10) || null
	const leftOnNote = (): boolean => !!storage()?.getItem(LEFT_AT)?.endsWith(' note')
	const startsOnNote = kept?.screen === 'note' && leftOnNote() && startsOn(leftAt(), true, Date.now()) === 'note'
	/** The copy on screen, until the note's own page is drawn under it. */
	let startCopy = $state.raw<FirstNote | null>(startsOnNote && kept?.screen === 'note' ? kept.note : null)
	/** What the note's own page draws from the database: the title, icon and cover, and the text. */
	function noteNow(key: string | null) {
		const at = rowOf(key)
		const db = at && blockTree.dbs.get(at.db)
		if (!at || !db || !db.loaded || !hasRow(db.source, at.row) || !db.source.bodyLoaded(at.row)) return null
		const fields = db.source.fields.filter((f) => f.primary || f.pageIcon || f.pageCover)
		return { at, fields, values: Object.fromEntries(fields.map((f) => [f.id, db.source.cell(at.row, f.id).value])), body: db.source.body(at.row) }
	}
	/** Notes when the app was last in front, and whether a note was (as it is left, a moment after a note changes, and as the screen changes: an app that is closed without being put away first says nothing). */
	function markLeft(): void {
		try {
			storage()?.setItem(LEFT_AT, `${Date.now()} ${noteShown && rowOf(blockTree.current) ? 'note' : 'home'}`)
		} catch {
			// Storage is full or off: the next visit starts on Home.
		}
	}
	/** Keeps the copy of the open note and of Home (a phone), or forgets the note's when no note is open. */
	function keepFirstScreen(): void {
		clearTimeout(keepTimer)
		if (!notesShape || !narrow) return
		markLeft()
		if (blockTree.status !== 'ready' || startCopy) return
		writeFirstScreen(storage(), FIRST_HOME, { screen: 'home', home: { recent: phoneHome.recent(3), counts: phoneHome.counts(), folder: phoneHome.folderName } })
		const key = blockTree.current
		if (!rowOf(key)) return void writeFirstScreen(storage(), FIRST_SCREEN, null)
		const now = noteNow(key)
		if (!now) return
		const note = packNote({ key: key!, row: now.at.row, fields: $state.snapshot(now.fields), values: now.values, body: now.body, top: noteScroller('[data-testid="phone-note"]')?.scrollTop ?? 0, back: listName, bookmarked: blockTree.isBookmarked(key!) })
		const pictures = pictureSizes('[data-testid="phone-note"]')
		if (pictures.some(Boolean)) note.pictures = pictures
		writeFirstScreen(storage(), FIRST_SCREEN, { screen: 'note', note })
	}
	let keepTimer: ReturnType<typeof setTimeout> | undefined
	// Kept a moment after the note changes or another opens, and as the app is left (onMount): not on each keystroke.
	$effect(() => {
		if (!notesShape || !narrow || blockTree.status !== 'ready') return
		const at = rowOf(blockTree.current)
		const later = () => {
			clearTimeout(keepTimer)
			keepTimer = setTimeout(keepFirstScreen, 1500)
		}
		later()
		if (!at) return
		const db = blockTree.dbs.get(at.db)
		if (!db.loaded) return
		return db.source.subscribe(later)
	})
	/** A tap on the copy's text: the caret goes there once the note's own page is in. */
	let startTap: { x: number; y: number } | null = null
	let tapDown: { x: number; y: number } | null = null
	/** The vault is open: the note's own page takes the copy's place once it is drawn, where the copy was scrolled to. */
	function handOver() {
		const done = () => {
			firstScreenDrawn()
			// The list behind the note, a moment after the note's own frame.
			requestAnimationFrame(() => setTimeout(() => void (listSeen = true), 50))
		}
		const copy = startCopy
		if (!copy) return done()
		// The note is gone, or another is open (a link opened the app): nothing to wait for.
		if (blockTree.current !== copy.key) {
			startCopy = null
			return done()
		}
		const real = '[data-testid="phone-note"]'
		whenNoteDrawn(real, () => {
			// Where the copy was scrolled to since it was drawn; else where the note was left (a long note's copy is only its start, and can't scroll that far).
			const place = () => {
				const from = noteScroller('[data-pw-start-note]')
				const to = noteScroller(real)
				const scrolled = !!from && Math.abs(from.scrollTop - Number(from.dataset.pwTop ?? 0)) > 2
				if (to) to.scrollTop = scrolled ? from!.scrollTop : copy.top
			}
			// The page is put where the copy is while still under it, so the pictures there start to
			// load (they load when they are near the screen), with room kept for the ones that aren't in.
			holdPictureRoom(real, copy.pictures)
			place()
			requestAnimationFrame(() => {
				void picturesIn(real).then(() => {
					const now = noteNow(copy.key)
					const same = !!now && sameNote(copy, now.values, now.body)
					place()
					startCopy = null
					// The same note: a tap on the copy's text was a tap on this text.
					if (same && startTap) void tick().then(() => caretAt(copy.key, startTap!))
					done()
				})
			})
		})
	}
	/** The caret goes in the open note's text and the keyboard comes up, with no tap in the text to do it. */
	async function takeCaret(key: string, wait = 0) {
		// A page still sliding in doesn't take the caret in the phone app, so it is put there again until it stays.
		await mayRaiseKeyboard(true)
		for (let tries = 0; tries < 12; tries++) {
			await new Promise((r) => setTimeout(r, tries ? 100 : wait))
			const now = rowEditors.get(key)
			// It's there, or the note was left already, or a field was tapped meanwhile.
			if (!now || !noteShown || blockTree.current !== key || document.activeElement?.matches('input, textarea') || (tries && now.view.hasFocus())) break
			now.view.focus()
		}
		await mayRaiseKeyboard(false)
	}
	/** Puts the caret in the note's text at a point of the screen, as a tap there would. */
	async function caretAt(key: string, at: { x: number; y: number }) {
		const view = rowEditors.get(key)?.view
		if (!view?.editable || !document.elementFromPoint(at.x, at.y)?.closest('.ProseMirror')) return
		const place = view.posAtCoords({ left: at.x, top: at.y })
		if (!place) return
		const { TextSelection } = await import('prosemirror-state')
		view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(place.pos))))
		await takeCaret(key)
	}
	/**
	 * A note is opening on a phone. Until its page is in place, a tap on the text you can already see
	 * lands on the screen it slides over, or on a page that doesn't take the caret yet, and is lost: it
	 * is kept instead, and is a tap on the note's text once the page is there.
	 */
	let stopKeeping: (() => void) | undefined
	async function keepTap(key: string | null) {
		stopKeeping?.()
		if (!phoneNotes || !key) return
		let tap: { x: number; y: number } | null = null
		let down: { x: number; y: number } | null = null
		const page = () => document.querySelector<HTMLElement>('[data-testid="phone-note"]')
		// The note's own buttons (Back) still work as it comes in.
		const ours = (e: TouchEvent) => e.target instanceof Element && (!page()?.contains(e.target) || !!e.target.closest('.ProseMirror'))
		const start = (e: TouchEvent) => (down = e.touches.length === 1 && ours(e) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null)
		const end = (e: TouchEvent) => {
			const t = e.changedTouches[0]
			if (!down || Math.hypot(t.clientX - down.x, t.clientY - down.y) > 10) return
			// No click on what is under the finger.
			if (e.cancelable) e.preventDefault()
			tap = { x: t.clientX, y: t.clientY }
		}
		window.addEventListener('touchstart', start, { capture: true, passive: true })
		window.addEventListener('touchend', end, { capture: true, passive: false })
		let on = true
		const stop = (stopKeeping = () => {
			on = false
			window.removeEventListener('touchstart', start, true)
			window.removeEventListener('touchend', end, true)
		})
		// In place: its text is drawn and its page has stopped moving.
		let was = NaN
		for (const from = performance.now(); on && performance.now() - from < 3000; ) {
			await new Promise((r) => requestAnimationFrame(r))
			const left = page()?.getBoundingClientRect().left ?? NaN
			// (An editor from an earlier visit to the note may still be on the map.)
			if (rowEditors.get(key)?.view.dom.isConnected && left === was && Math.abs(left) < 1) break
			was = left
		}
		if (!on) return
		stop()
		if (tap && noteShown && blockTree.current === key) await caretAt(key, tap)
	}
	let pushed = $state(startsOnNote)
	let noteShown = $state(startsOnNote)
	// The notes list is behind that note: it is drawn once the note is, or as soon as it is asked
	// for (Back), so the note doesn't wait for a list no one can see yet.
	let listSeen = $state(!startsOnNote)
	$effect.pre(() => {
		if (!noteShown) listSeen = true
	})
	/** The side pane, on a phone: a sheet over the note. */
	let sideSheet = $state(false)
	// A Notes workspace on a phone has a screen more: Home (PhoneHome), then Folders or Tags
	// (`browse`, PhoneBrowse), then a list of notes over it (`listOpen`, a MasterDetail around the
	// list and its note), then the note. All Notes, Bookmarks and a note opened from Home skip the
	// screens between (no `browse`), and a note's Back goes where it was opened from (`noteFrom`).
	let browse = $state<'folders' | 'tags' | null>(null)
	let listOpen = $state(startsOnNote)
	let noteFrom = $state<'home' | 'list' | 'search'>('home')
	const phoneNotes = $derived(notesShape && narrow)
	// Which of a phone's screens is in front, for what is laid out by it (where toasts sit).
	$effect(() => {
		if (!notesShape) return
		const screen = !phoneNotes ? null : !pushed ? 'home' : noteShown ? 'note' : 'list'
		if (screen) document.documentElement.dataset.phoneScreen = screen
		else delete document.documentElement.dataset.phoneScreen
		if (screen && blockTree.status === 'ready') untrack(markLeft)
	})
	/** The left-edge swipe: where it starts (px from the edge) and how far it goes to count. */
	const EDGE_SWIPE = { edge: 24, far: 64 }
	// The list over Folders or Tags is a history entry of its own (the kit's MasterDetail keeps one
	// entry under one name, which the note's takes), so Back goes note, list, Folders, Home.
	let listEntry = false
	$effect(() => {
		if (!notesShape) return
		const now = phoneNotes && listOpen && browse !== null
		if (now && !listEntry) {
			listEntry = true
			window.history.pushState({ ...(window.history.state ?? {}), pwList: true }, '')
		} else if (!now && listEntry) {
			listEntry = false
			if (window.history.state?.pwList) window.history.back()
		}
	})
	onMount(() => {
		if (!notesShape) return
		const popped = () => {
			if (!listEntry || window.history.state?.pwList) return
			listEntry = false
			listOpen = false
		}
		window.addEventListener('popstate', popped)
		return () => window.removeEventListener('popstate', popped)
	})
	// A swipe in from the left edge goes back, as Back does: every screen over Home is a history
	// entry, so it is the browser's Back. (It follows the finger's end, not the finger: the screen
	// slides once the swipe is done.)
	onMount(() => {
		if (!notesShape) return
		let from: { x: number; y: number } | null = null
		// Settings or Theme over the screen: the swipe is its Back.
		// A screen on its way out is inert: its Back has been pressed.
		const pageBack = () => [...document.querySelectorAll<HTMLElement>('[data-state="open"] [data-phone-back]')].filter((back) => !back.closest('[inert]')).at(-1)
		const down = (e: TouchEvent) => {
			const t = e.touches[0]
			from = ((phoneNotes && pushed) || pageBack()) && e.touches.length === 1 && t.clientX < EDGE_SWIPE.edge ? { x: t.clientX, y: t.clientY } : null
		}
		const up = (e: TouchEvent) => {
			const t = e.changedTouches[0]
			const went = from && t.clientX - from.x > EDGE_SWIPE.far && Math.abs(t.clientY - from.y) < EDGE_SWIPE.far
			from = null
			const over = went && pageBack()
			if (over) over.click()
			else if (went) window.history.back()
		}
		window.addEventListener('touchstart', down, { passive: true })
		window.addEventListener('touchend', up, { passive: true })
		return () => {
			window.removeEventListener('touchstart', down)
			window.removeEventListener('touchend', up)
		}
	})
	/** Search (PhoneSearch): over whatever screen it was opened from; it waits, unseen, under a note found in it. */
	let searchOpen = $state(false)
	let searchWithin = $state<string | null>(null)
	let searchUnder = $state<{ pushed: boolean; listOpen: boolean } | null>(null)
	/** Shows the open note's screen (a phone). MasterDetail adds its history entry over the shell's own. */
	function showNote(from?: 'home' | 'list' | 'search') {
		if (!narrow) return
		if (phoneNotes) {
			noteFrom = from ?? (noteShown ? noteFrom : pushed && listOpen ? 'list' : 'home')
			if (!pushed) browse = null
			listOpen = true
		}
		pushed = true
		noteShown = true
	}
	/** Back from the note to where it was opened from (MasterDetail takes its history entry back; `noteClosed` does the rest). */
	function hideNote() {
		noteShown = false
	}
	/** A folder in the open note's path (a phone's title card): its notes, where the note was. Home is a step further back. */
	function showFolder(id: string) {
		noteFrom = 'list'
		searchUnder = null
		searchOpen = false
		if (notesShape) blockTree.go(id)
		else goToFolder(id)
		showList()
	}
	/** The side pane on a phone: iOS's own card in the phone app, for a Notes workspace's note; a sheet in a browser. */
	function openSide() {
		if (phoneNotes && isNativeApp()) void import('./lib/phone/side-card.svelte').then(({ sideCard }) => sideCard(plugins, pluginApp, blockTree.title(blockTree.current ?? ''), () => (sideSheet = true)))
		else sideSheet = true
	}
	/** Shows the notes list (a phone): from home, or from a note. */
	function showList() {
		if (!narrow) return
		if (phoneNotes && !pushed) browse = null
		if (phoneNotes) listOpen = true
		pushed = true
		if (noteShown) noteShown = false
	}
	/** Home, from any depth: every screen over it goes at once, each taking its history entry with it. */
	function goHome() {
		noteShown = false
		listOpen = false
		pushed = false
	}
	// A note's screen has closed (its Back, the browser's, a swipe): one opened from Home goes back
	// there, and one found in Search goes back to the search, over the screen it was opened from.
	let noteWas = untrack(() => noteShown)
	$effect.pre(() => {
		const now = noteShown
		if (now === noteWas) return
		noteWas = now
		if (now || !untrack(() => phoneNotes)) return
		untrack(() => {
			leftFresh()
			if (noteFrom === 'search' && searchUnder) {
				listOpen = searchUnder.listOpen
				pushed = searchUnder.pushed
				searchUnder = null
			} else if (noteFrom === 'home') goHome()
			noteFrom = 'list'
		})
	})
	/** A note opened from Home, a list's bar or Search: it shows over where it was opened from. */
	function openPhoneNote(key: string, from: 'home' | 'list' | 'search') {
		if (from === 'search') searchUnder = { pushed, listOpen }
		blockTree.go(key)
		showNote(from)
		void keepTap(key)
	}
	/** A tile on Home: All Notes and Bookmarks open their notes; Folders and Tags open their list. */
	function openHomeList(list: HomeList) {
		if (list === 'folders' || list === 'tags') {
			browse = list
			listOpen = false
		} else {
			browse = null
			blockTree.go(list === 'all' ? blockTree.allNotes() : BOOKMARKS)
			listOpen = true
		}
		noteShown = false
		pushed = true
	}
	/** Back from a list of notes: to Folders or Tags when it was opened there, else Home. */
	const listBack = () => (browse ? (listOpen = false) : goHome())
	/** The folder or tag whose notes show (not All Notes or Bookmarks): where the bar's New files a note, and what Search looks in first. */
	function listPlace(): { folder?: string; tag?: string } {
		const shown = listOpen ? blockTree.listShown() : null
		if (!shown) return {}
		if (shown.startsWith(TAG)) return { tag: blockTree.tags().find((t) => t.id === shown.slice(TAG.length))?.label ?? shown.slice(TAG.length) }
		return blockTree.get(shown)?.folder ? { folder: shown } : {}
	}
	function openSearch() {
		const shown = pushed && listOpen ? blockTree.listShown() : null
		searchWithin = shown && (shown.startsWith(TAG) || blockTree.get(shown)?.folder) ? shown : null
		searchOpen = true
	}
	/** The sheet of folders captures can go to (a browser's: the phone app shows a card of iOS's own). */
	let folderPick = $state(false)
	async function pickCaptureFolder() {
		const rows = blockTree.folders().map((f) => ({ id: f.id, label: blockTree.folderPath(f.id), icon: f.title?.trim().toLowerCase() === 'inbox' ? 'inbox' : 'folder', pressed: f.id === phoneHome.folder }))
		const picked = await pickOnCard({ title: 'Default Folder', message: 'New notes, recordings and photos go here.', rows })
		if (picked === undefined) folderPick = true
		else if (picked) phoneHome.folder = picked
	}
	let photoPick = $state<HTMLInputElement | null>(null)
	let photoFor: { folder?: string; tag?: string } = {}
	/** A capture was kept: said, with a way to it. It's first in Recent. */
	const captured = (what: string) => (key: string, folder: string) => toaster.success(`${what} to ${folder}`, { action: { label: 'Open', onClick: () => openPhoneNote(key, pushed ? 'list' : 'home') } })
	const folderNameOf = (place: { folder?: string }) => (place.folder && blockTree.get(place.folder)?.title) || phoneHome.folderName
	/** Home's dock and a list's New: a note or a photo is a new note, open on its own screen; Voice starts recording at once. */
	function capture(kind: Capture, place: { folder?: string; tag?: string } = {}) {
		if (kind === 'voice') return void recorder.begin(voiceNote(place, (key) => captured('Recording saved')(key, folderNameOf(place))))
		if (kind === 'photo') {
			photoFor = place
			return photoPick?.click()
		}
		void newPhoneNote('note', place)
	}
	/** A note just made from the dock or a list's New, while its screen is open: one left with nothing in it isn't kept. */
	let fresh: { key: string; title: string } | null = null
	/**
	 * A new note in `place` (else the default folder), named for the day ("New Note, Dec 21"), on its
	 * own screen with the caret in its text; `files` (a photo) go in first.
	 */
	async function newPhoneNote(kind: CaptureKind, place: { folder?: string; tag?: string } = {}, files: File[] = []): Promise<void> {
		const title = captureTitle(kind, new Date())
		const key = await addNote({ title, ...place })
		if (!key) return void toaster.error('That note couldn’t be made.')
		fresh = { key, title }
		openPhoneNote(key, pushed ? 'list' : 'home')
		// Its editor is made as the screen slides in.
		for (let waited = 0; !rowEditors.has(key) && waited < 5000; waited += 50) await new Promise((r) => setTimeout(r, 50))
		const editor = rowEditors.get(key)
		if (!editor || !noteShown || blockTree.current !== key) return
		if (files.length) {
			// As a paste of the files: the editor keeps and places them as it does any picture.
			const data = new DataTransfer()
			for (const f of files) data.items.add(f)
			editor.view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
		}
		await takeCaret(key, 350)
	}
	/** A new note's screen was left: with no text and its first name, it goes, once the screen has slid away. */
	function leftFresh() {
		const was = fresh
		fresh = null
		if (!was) return
		rowEditors.get(was.key)?.flush()
		setTimeout(() => {
			const at = rowOf(was.key)
			if (!at || (noteShown && blockTree.current === was.key) || blockTree.title(was.key) !== was.title) return
			const source = blockTree.dbs.get(at.db).source
			if (source.rows.includes(at.row) && source.textIsHere(at.row) && !blockTexts(source.body(at.row), 1).length) void blockTree.discardRow(at.db, at.row)
		}, 600)
	}
	/** The dock's buttons this device has: Voice where it can record. (Scan needs the phone's document scanner, which the shell doesn't offer yet.) */
	const captures = $derived<Capture[]>(['note', ...(recorder.available ? (['voice'] as const) : []), 'photo'])
	/** Back in front after more than five minutes away: Home, unless something is under way (a recording, a note being written in a sheet). */
	function cameBack() {
		const left = leftAt()
		if (!phoneNotes || !pushed || left === null || Date.now() - left < BACK_TO_NOTE_MS) return
		if (recorder.state !== 'idle' || searchOpen || sideSheet || document.querySelector('[role="dialog"]')) return
		;(document.activeElement as HTMLElement | null)?.blur?.()
		goHome()
	}
	// The folder tree holds the folder's notes (Show Notes): a phone's Back from a note goes home to
	// it, not to a list of the same notes.
	$effect.pre(() => {
		if (narrow && treeOnly && pushed && !noteShown) pushed = false
	})
	// A Notes workspace's note opened from somewhere else (a link, Search Notes, a restore): its screen shows.
	let rowWas = untrack(() => blockTree.current)
	let rowSeen = !notesShape
	$effect.pre(() => {
		const now = blockTree.current
		const ready = blockTree.status === 'ready'
		if (now === rowWas && (rowSeen || !ready)) return
		rowWas = now
		// The note that was open as the workspace opened isn't one just opened: a phone's visit starts on Home unless it was left a moment ago (below).
		if (!rowSeen) return void (rowSeen = ready)
		if (notesShape && narrow && rowOf(now)) untrack(() => showNote())
	})
	// A visit on a phone starts on the note that was open last, with its list and home behind it.
	let phoneStarted = false
	$effect.pre(() => {
		if (phoneStarted || !notesShape || !narrow || blockTree.status !== 'ready') return
		phoneStarted = true
		if (!startsOnNote) return
		if (rowOf(blockTree.current)) untrack(() => showNote('home'))
		// The note it was to start on is gone (deleted in another window): home.
		else {
			startCopy = null
			goHome()
		}
	})
	// Home shows no note and no list; a wide window has no sheet.
	$effect.pre(() => {
		if (!pushed) (noteShown = false), (listOpen = false)
	})
	$effect.pre(() => {
		if (!narrow) sideSheet = false
		// A phone has no Focus Mode: a note already has its whole screen.
		else if (writingModes.focus) writingModes.focus = false
	})
	// Across the breakpoint the note's page is drawn again (in the stack, or in its tab): what's still
	// typed in it goes to its session first, so the new page starts from it.
	let wasNarrow = untrack(() => narrow)
	$effect.pre(() => {
		if (narrow === wasNarrow) return
		wasNarrow = narrow
		untrack(() => views.flush())
	})

	const note = $derived(ws.notes.find((n) => n.id === ws.note) ?? null)
	/** The folder's attachments (files that aren't notes), and the one open in the note's place. */
	const files = new Attachments(ws)
	// Show Notes (Settings › General): the folder tree holds the notes and files, and a folder opens in
	// place, so the notes list shows only for All Notes, Bookmarks and tags.
	const treeFiles = new TreeFiles(ws, () => app.treeNotes)
	const treeOnly = $derived(app.treeNotes && ws.inFolder)
	/** More Backgrounds… (the ⋯ menu's Paper Background): the picture picker for this note's desk. */
	let deskOpen = $state(false)
	/** The note whose Paper Background the picker sets: the one whose desk was right-clicked, else the open note. */
	let deskFor = $state<string | null>(null)
	const deskNote = $derived(deskOpen ? (deskFor ?? note?.id ?? null) : null)
	$effect(() => {
		if (!deskOpen) deskFor = null
	})
	/** The desk's right-click menu: where, and for which pane's note. */
	let deskMenuAt = $state<ContextMenuOpen | null>(null)
	let deskMenuFor = $state<{ id: string } | null>(null)
	// A Block Tree page's desk, right-clicked: the same menu.
	$effect(() => {
		const m = pageDeskUi.menu
		if (!m) return
		deskMenuFor = { id: m.id }
		deskMenuAt = { at: { x: m.x, y: m.y } }
		pageDeskUi.menu = null
	})
	// The cover setting, for the app's stylesheet.
	$effect(() => {
		document.documentElement.dataset.pwCovers = app.covers
	})
	/** The note whose desk picture is being repositioned. */
	let deskEditFor = $state<string | null>(null)
	const folder = $derived(ws.folders.find((f) => f.id === ws.folder) ?? null)
	const writable = (id: string | null | undefined) => !!id && !!ws.rootOf(id)?.fs

	// The open notes, as tabs that split side by side or stacked (the kit's ContentTabs and DocGroups).
	// Each group of tabs (a pane) has its own editor (NoteViews); the active group's open note is
	// `ws.note`, so the notes list, the breadcrumbs, the side pane and every command follow it.
	const tabs = noteTabs()
	const views = new NoteViews({
		make: (id) => (writable(id) ? new NoteSession(id, ws.fsOf(id), noteSchema, written) : null),
		extensions: () => [undoKeys, spelling(speller)],
		opened: () => history.close(),
		ready: (s) => deskReady(s.id),
		error: (m) => toaster.error(m),
		rescued: (_s, path) => {
			void ws.refresh()
			toaster.warning('Unsaved changes kept in a copy', { description: `They couldn’t go into the note, so they’re in “${path.split('/').pop()}” beside it.`, duration: Infinity })
		},
	})
	/** The active pane, and what it shows: the note being worked on. */
	const view = $derived(views.get(tabs.layout.activeId) ?? null)
	const session = $derived(view?.session ?? null)
	const editor = $derived(view?.current ?? null)
	const section = $derived(view?.section ?? [])
	// Each group's editor shows its open note (before the DOM updates, so a new pane draws at once).
	$effect.pre(() => {
		if (!ws.ready) return
		const want = tabs.layout.groups.map((g): [string, string | null] => {
			const id = noteOfTab(g.tabs.doc)
			return [g.id, id && writable(id) ? id : null]
		})
		untrack(() => views.sync(want))
	})
	// The notes list's search marks its words in each open note.
	followListSearch(views)
	// Each group's last attachment stays drawn, hidden, while a note shows there: a PDF goes back to
	// where it was at once (the browser's viewer opens a PDF at page one, then jumps).
	let keptFile = $state<Record<string, string>>({})
	$effect.pre(() => {
		const open = new Set(tabs.keys)
		const was = untrack(() => keptFile)
		const next: Record<string, string> = {}
		for (const g of tabs.layout.groups) {
			const t = tabOf(g.tabs.doc)
			if (t?.kind === 'file') next[g.id] = t.id
			else if (was[g.id] && open.has(tabKey('file', was[g.id]))) next[g.id] = was[g.id]
		}
		if (Object.keys(next).length !== Object.keys(was).length || Object.entries(next).some(([g, id]) => was[g] !== id)) keptFile = next
	})
	/** A tab's note or attachment still exists (or is in an opened folder that's waiting for access, so can't be listed). */
	function tabExists(key: string): boolean {
		const t = tabOf(key)
		if (t?.kind === 'file') return !!ws.rootOf(t.id) && !files.missing.includes(t.id)
		if (t?.kind !== 'note') return false
		const root = ws.rootOf(t.id)
		return !!root && (!root.fs || ws.notes.some((n) => n.id === t.id))
	}
	// The active tab and `ws.note` follow each other: a note picked elsewhere (the list, search, New
	// Note) shows in the active tab (or goes to its tab, if it has one), and a tab picked, closed or
	// moved makes its note the picked one. A note that's gone closes its tabs.
	let pickedWas: string | null = null
	let hadTabs = false
	/** The last tab was closed: the list doesn't open its first note (the note area stays empty until a note is picked). A note that's gone takes its tab with it, and then the list does. */
	let closedAll = $state(false)
	$effect.pre(() => {
		if (!ws.ready) return
		void ws.notes
		void ws.roots
		void files.missing
		const picked = ws.note
		void tabs.layout.doc
		untrack(() => {
			const pruned = pruneTabs(tabs, tabExists) > 0
			// The attachments open in tabs (one kept from last time is read from disk), and the active tab's.
			files.keep(tabs.keys.map(tabOf).flatMap((t) => (t?.kind === 'file' ? [t.id] : [])))
			const active = tabOf(tabs.layout.doc)
			if (picked !== pickedWas && picked && noteOfTab(tabs.layout.doc) !== picked) tabs.show(tabKey('note', picked))
			const shown = noteOfTab(tabs.layout.doc)
			// A tab picked (the note didn't come from the list): the list goes to its note's folder when it
			// doesn't show it, its parents open in the sidebar, and the list scrolls to it (ListPane's own).
			// Not when the tab came forward because the one before it went (a deleted attachment's): the
			// list stays where it was.
			if (shown && !pruned && picked === pickedWas && shown !== pickedWas && !ws.lists(shown)) {
				const n = ws.notes.find((x) => x.id === shown)
				if (n) {
					for (const f of ws.pathTo(n.folder).slice(0, -1)) ws.setOpen(f.id, true)
					ws.pickFolder(n.folder)
				}
			}
			if (ws.note !== shown) ws.note = shown
			files.current = active?.kind === 'file' ? files.get(active.id) : null
			pickedWas = ws.note
			if (tabs.has || pruned) closedAll = false
			else if (hadTabs) closedAll = true
			hadTabs = tabs.has
			// Each tab's last title, for its tab while the notes are read on the next start.
			for (const k of tabs.keys) tabs.note(k, ws.notes.find((n) => n.id === noteOfTab(k))?.title ?? files.opened[tabOf(k)?.id ?? '']?.name)
		})
	})
	/** Open in New Tab (a row's menu, ⌘-click); `background` (a middle-click) leaves the open tab open. */
	function openInNewTab(id: string, background = false) {
		if (files.has(id)) files.pick(id, true, background)
		else tabs.openNew(tabKey('note', id), background)
	}
	// An attachment picked in the list opens in the active tab (or goes to its tab), as a note does.
	files.onopen = (id, newTab, background) => (newTab ? tabs.openNew(tabKey('file', id), background) : tabs.show(tabKey('file', id)))
	/** How a tab shows: its note's title, or its file's name and kind. */
	function tabItem(key: string) {
		const t = tabOf(key)
		if (t?.kind === 'file') {
			const a = files.get(t.id)
			return { label: a?.name ?? (tabs.titles[key] || t.id.slice(t.id.lastIndexOf('/') + 1)), icon: a ? KIND_ICON[a.kind] : ('lucide:file' as const) }
		}
		const id = noteOfTab(key)
		if (!id) return undefined
		const n = ws.notes.find((x) => x.id === id)
		return { label: (n ? n.title : tabs.titles[key]) || 'Untitled', icon: 'lucide:file-text' as const }
	}
	/** The tabs the Tabs commands act on: the open pages in a Block Tree, else the open notes. */
	const T = blocks ? blockTree.tabs : tabs
	/** How a page's tab shows: its title, and its icon when that's one of the app's icons. */
	function pageTab(id: string) {
		const icon = blockTree.get(id)?.icon
		return { label: blockTree.title(id), icon: typeof icon === 'string' && icon.startsWith('lucide:') ? (icon as IconName) : blockTree.isDatabase(id) ? ('lucide:database' as const) : ('lucide:file-text' as const) }
	}
	/** Whether the open pages' tab bar shows (a second tab or a split): the sidebar's button moves into it then. */
	const pageTabBar = $derived(blocks && (blockTree.tabs.layout.groups.length > 1 || blockTree.tabs.layout.group.tabs.tabs.length > 1))
	const corners = $derived(cornerGroups(tabs))
	/** Whether the tab bar shows: a second tab or a split (DocGroups' `hideSingle`). The pane toggles move into it then. */
	const tabBar = $derived(tabs.layout.groups.length > 1 || tabs.layout.group.tabs.tabs.length > 1)
	function written(s: NoteSession, before: string, after: string, why: WriteReason) {
		ws.noteWritten(s.id, after, s.modified)
		history.written(s, before, after, why)
	}
	// A rename or move (here or by an undo) takes the open note, and the history's entries, with it.
	// Text Width is one setting for every note (Settings › Editor): widths notes kept from before go.
	if (!blocks) for (const [id, own] of Object.entries(pageText.saved())) if (own.width !== undefined) pageText.set(id, { width: undefined })
	// A rename or move changed links in notes: typing is saved first, and open notes read the new text.
	ws.onbeforerelink = async () => {
		views.flush()
		// A held note (the one being renamed) saved as its hold began; waiting on it here would never end.
		await Promise.all(views.sessions.filter((s) => !s.held).map((s) => s.save()))
	}
	ws.onrelinked = (ids) => {
		for (const s of views.sessions) if (ids.includes(s.id)) void s.checkAfterHold()
	}
	ws.onrekey = (move) => {
		// A note's own text settings and writing modes are kept under its id: they follow it.
		for (const [id, own] of Object.entries(pageText.saved())) {
			const to = move(id)
			if (to && to !== id) {
				pageText.set(to, own)
				pageText.drop(id)
			}
		}
		movedInOrders(move)
		for (const id of Object.keys(pageDesk.saved())) {
			const to = move(id)
			if (to && to !== id) pageDesk.move(id, to)
		}
		for (const s of views.sessions) {
			const to = move(s.id)
			if (to && to !== s.id)
				for (const mode of ['paper', 'hemingway'] as const) {
					const on = writingModes.on(s.id, mode)
					if (on !== writingModes.on(to, mode)) writingModes.set(to, mode, on)
				}
		}
		// Files open in tabs keep showing under their new names (renamed from the path bar).
		for (const [id, a] of Object.entries(files.opened)) {
			const to = move(id)
			if (!to || to === id) continue
			const { path } = splitId(to)
			const name = path.slice(path.lastIndexOf('/') + 1)
			files.opened[to] = { ...a, id: to, path, folder: move(a.folder) ?? a.folder, name, kind: kindOf(name) }
		}
		// Open notes and their tabs take the new ids.
		views.moved(move)
		rekeyTabs(tabs, move)
		history.moved(move)
		icons.moved(move)
		bookmarks.moved(move)
		nav.moved(move)
	}
	ws.bookmarks = () => bookmarks.ids

	// Undo: one history for typing and file actions (lib/history). ⌘Z in the page goes to it
	// through the extension below; anywhere else, through the kit's undo router.
	const history = new AppHistory({
		ws,
		get session() {
			return session
		},
		get editor() {
			return plainOn ? null : editor
		},
		open: (id) => {
			const o = views.of(id, tabs.layout.activeId)
			return o && { session: o.session, editor: plainText.current ? null : o.editor }
		},
		error: (m) => toaster.error(m),
	})
	$effect(() => installUndoRouter())
	$effect(() => () => history.dispose())
	// The notes' tags, set from a list row or Note Info: written to the front matter, one undo each.
	const tags = new NoteTags({
		ws,
		change: (id, edit) => history.change(id, edit),
		error: (m) => toaster.error(m),
		hueOf: (t) => {
			const i = icons.tag(t)
			return i.type === 'icon' ? i.color : undefined
		},
	})
	$effect(() => tags.sync())
	// Back and Forward between notes (⌘[ and ⌘]): every note shown is a step.
	const nav = new NoteNav()
	$effect(() => nav.saw(ws.note))
	const noteExists = (id: string) => ws.notes.some((n) => n.id === id)
	function walk(dir: 'back' | 'forward') {
		const id = dir === 'back' ? nav.goBack(noteExists) : nav.goForward(noteExists)
		if (!id) return
		ws.note = id
		openNote(id, false)
	}
	const undoKeys: Extension = {
		name: 'app-undo',
		// Before the kit's history keys (priority 0): the app's history decides, and calls the
		// editor's own undo while the page's typing is the newest thing done.
		keys: () => ({
			'Mod-z': { run: () => (history.undo(), true), priority: 100 },
			'Shift-Mod-z': { run: () => (history.redo(), true), priority: 100 },
			'Mod-y': { run: () => (history.redo(), true), priority: 100 },
		}),
	}
	/** Saves the open notes now (⌘S, the window losing focus). */
	async function saveNow() {
		views.flush()
		for (const editor of rowEditors.values()) editor.flush()
		await Promise.all([...views.sessions.map((s) => s.save()), blocks ? blockTree.flush() : undefined])
	}
	/** Saves whatever is open, of any kind, before a new version of the app loads. Throws if a note couldn't be saved. */
	async function saveEverything() {
		await Promise.all([saveNow(), saveCodeFiles()])
		if (views.sessions.some((s) => s.dirty)) throw new Error('A note isn’t saved')
	}
	/** Rename from the notes list: through the note's session when it's open, so typing there keeps its file. */
	async function renameFromList(id: string, title: string) {
		const open = views.of(id)
		if (open) return renameNote(open.session, title)
		try {
			const r = await ws.renameNote(id, title)
			if (r) linksToast(history.file(`Renamed to ${title}`, r.step), r.step)
		} catch (e) {
			toaster.error((e as Error).message)
		}
	}
	/** What a move's link changes say in its toast: "Updated links in 3 notes", or nothing. */
	function linksSaid(step: FileStep, lead = '') {
		const n = step.kind === 'move' ? (step.links?.length ?? 0) : 0
		return n ? `${lead}Updated links in ${n} ${n === 1 ? 'note' : 'notes'}` : ''
	}
	/** A rename (which has no toast of its own) that changed links says so, with Undo. */
	function linksToast(entry: Entry, step: FileStep) {
		const said = linksSaid(step)
		if (said) toaster.success(said, { action: { label: 'Undo', undo: true, onClick: () => history.undoEntry(entry) } })
	}
	async function duplicateNote(id: string) {
		try {
			await saveNow()
			const r = await ws.duplicateNote(id)
			history.file('Duplicate', r.step)
			ws.note = r.id
		} catch (e) {
			toaster.error((e as Error).message)
		}
	}
	/** Rename a file that isn't a note (an attachment, a code file) from its path bar. */
	async function renameFromBar(id: string, name: string) {
		try {
			await saveCodeFiles()
			const r = await ws.renameFile(id, name)
			if (r) linksToast(history.file(`Renamed to ${name}`, r.step), r.step)
		} catch (e) {
			toaster.error((e as Error).message)
		}
	}
	async function renameNote(s: NoteSession | null, title: string) {
		if (!s) return
		try {
			const r = await s.hold(() => ws.renameNote(s.id, title))
			if (r) linksToast(history.file(`Renamed to ${title}`, r.step), r.step)
		} catch (e) {
			toaster.error((e as Error).message)
		}
	}
	onMount(() => {
		// A failed save is said where it failed.
		const away = (): void => void saveNow().catch(() => {})
		const leave = (e: BeforeUnloadEvent) => {
			views.flush()
			for (const s of views.sessions) void s.save()
			if (views.sessions.some((s) => s.dirty)) e.preventDefault()
		}
		// Another app's change to an open note: looked for every few seconds while the window shows.
		const look = setInterval(() => {
			if (document.visibilityState !== 'visible') return
			// What's typed goes to its note first: a change from outside then meets it as a conflict, never over it.
			views.flush()
			for (const s of views.sessions)
				void s.check().then((r) => {
					if (r === 'gone') void ws.refresh(undefined, { outside: true })
				})
		}, 2000)
		// A phone puts the app away (and may close it) without blur or beforeunload: save as it goes.
		const hidden = () => document.visibilityState === 'hidden' && away()
		window.addEventListener('blur', away)
		window.addEventListener('beforeunload', leave)
		window.addEventListener('pagehide', away)
		document.addEventListener('visibilitychange', hidden)
		return () => {
			clearInterval(look)
			window.removeEventListener('pagehide', away)
			document.removeEventListener('visibilitychange', hidden)
			window.removeEventListener('blur', away)
			window.removeEventListener('beforeunload', leave)
		}
	})
	/** Plain Text Mode: every note's Markdown as plain text, as Obsidian's Source mode. Kept in this browser. */
	const plainText = persisted<boolean>('parasol-writer:plain-text', false, { valid: (v) => typeof v === 'boolean' })
	const plainOn = $derived(!!session && plainText.current)
	function setPlain(on: boolean) {
		if (on) views.flush()
		else for (const s of views.sessions) void s.save().then(() => s.rev++)
		plainText.current = on
	}

	/** Home's gear on a phone's card: the same rows as its menu (homeTools). */
	const gearMenu = pageMenu(
		() => workspaces.info.name,
		() => [
			{ id: 'theme', label: 'Theme', icon: 'palette', run: () => (themeOpen = true) },
			{ id: 'settings', label: 'Settings', icon: 'settings', run: () => commands.run('app.settings') },
			...(sync.on ? [{ id: 'sync', label: 'Sync', value: syncText(sync.status).title, icon: 'cloud', run: () => openSettings('account') }] : []),
			{ id: 'trash', label: 'Trash', icon: 'trash', group: 'trash', run: () => (pageTrashOpen = true) },
		],
	)

	// The writing modes, the kit's: Focus for the window (the sidebar and the panes step away, and
	// come back as they were), Paper and Hemingway for each note.
	let paneWas: { notes: boolean | undefined; side: boolean; list: boolean } | null = null
	// Focus Mode on <html>, for the installed app's title strip (window-controls.css drops its line).
	$effect(() => {
		document.documentElement.toggleAttribute('data-focus-mode', writingModes.focus)
	})
	// A reload in Focus Mode stays in it.
	if (beforeFocus?.reloaded && !viewport.handheld && window.innerWidth >= 560) writingModes.focus = true
	/** The sidebar as Focus Mode found it (it reads it, then hides it). */
	let sidebarWas: SidebarMode = 'open'
	focusWindow({
		sidebar: { get: () => (sidebarWas = sidebarMode), set: (m) => (sidebarMode = m) },
		onchange: (on) => {
			// The page fills the window, edge to edge: the inset (or floating) frame goes for now.
			look.hold(on ? { layout: 'flush' } : null)
			if (on) {
				paneWas = { notes: notesOpen, side: sideOpen, list: blockTree.listOpen.current }
				keepPanes(FOCUS_PANES, { sidebar: sidebarWas, notes: notesOpen, side: sideOpen } satisfies PanesWere)
				if (notesShape) keepPanes(FOCUS_LIST, { open: paneWas.list })
				notesOpen = sideOpen = false
				// A Notes workspace's list pane steps away too.
				if (notesShape) blockTree.listOpen.current = false
			} else if (paneWas) {
				notesOpen = paneWas.notes
				if (notesShape) blockTree.listOpen.current = paneWas.list
				sideOpen = paneWas.side
				paneWas = null
				forgetPanes(FOCUS_PANES)
				forgetPanes(FOCUS_LIST)
			}
		},
	})
	/** The page Paper Mode's commands act on: a Block Tree's open page, else the open note. */
	const paperId = $derived(blocks ? blockTree.current : (session?.id ?? null))
	const paperOn = $derived(!!paperId && writingModes.on(paperId, 'paper'))
	const hemingwayOn = $derived(!!paperId && writingModes.on(paperId, 'hemingway'))
	/** The active pane's page (in a split, each pane has one). */
	/** A Notes workspace's open row, as its page is drawn (the tab in front). */
	const rowPage = () => (notesShape && rowOf(blockTree.current) ? (root?.querySelector<HTMLElement>(`[data-pw-row="${CSS.escape(blockTree.current!)}"]`) ?? null) : null)
	/** A Notes workspace's open note (a folder's row), by its key. */
	const noteRow = () => (notesShape && blockTree.isNote(blockTree.current) ? blockTree.current : null)
	function deleteRow() {
		const r = rowOf(blockTree.current)
		if (r) blockTree.removeRow(r.db, r.row)
	}
	const activePage = () => root?.querySelector<HTMLElement>('[data-dgroup][data-active] [data-testid="page"]') ?? root?.querySelector<HTMLElement>('[data-testid="page"]') ?? null
	// workaround: the writing modes' default keys aren't exported, so they're repeated here (as the Notes demo does).
	// The Teleprompter: the open note's page, read-only, scrolling over the whole window.
	let prompter = $state<{ content: HTMLElement; title: string } | null>(null)
	function openPrompter() {
		const row = rowPage()
		if (row) {
			const text = row.querySelector<HTMLElement>('.ProseMirror')
			if (text) prompter = { content: text, title: blockTree.title(blockTree.current!) }
			return
		}
		const page = activePage()?.querySelector<HTMLElement>('.ProseMirror')
		if (page && note) prompter = { content: page, title: note.title || 'Untitled' }
	}
	const MODE_KEYS = { fullScreen: 'Mod+Alt+F', focus: 'Mod+Shift+M', hemingway: 'Mod+Alt+E', paper: 'Mod+Alt+P', plain: 'Mod+Alt+S', teleprompter: 'Mod+Alt+R' }
	function setMode(mode: 'focus' | 'hemingway' | 'paper', on: boolean, s: { id: string } | null = blocks ? (blockTree.current ? { id: blockTree.current } : null) : session) {
		if (mode === 'focus') writingModes.focus = on
		else if (!s) return
		else if (mode === 'paper') void setPaper(s.id, on)
		else writingModes.set(s.id, mode, on)
	}
	/** The modes in a page's menu card on a phone (pageModes, below, is the web menu's). */
	const cardModes = (id: string, background: () => void) => {
		const paper = writingModes.on(id, 'paper')
		return [
			{ id: 'hemingway', label: 'Hemingway Mode', icon: 'feather', group: 'modes', on: writingModes.on(id, 'hemingway'), run: () => setMode('hemingway', !writingModes.on(id, 'hemingway'), { id }) },
			{ id: 'paper', label: 'Paper Mode', icon: 'file-text', group: 'modes', on: paper, run: () => setMode('paper', !writingModes.on(id, 'paper'), { id }) },
			...(paper ? [{ id: 'paper-options', label: 'Paper Mode Options', icon: 'sliders-horizontal', group: 'modes', items: paperRows(id, background) }] : []),
		]
	}
	modeRows.of = (id) => cardModes(id, () => ((deskFor = id), (deskOpen = true)))
	/** The pane whose note menu is open. */
	let noteMenuFor = $state<string | null>(null)
	/** The open note's menu as a card. */
	const noteMenu = pageMenu(
		() => note?.title || 'Untitled',
		() => {
			const id = session?.id
			if (!id) return []
			return [
				bookmarkRow(bookmarks.has(id), () => bookmarks.toggle(id)),
				...textRows(id, undefined, true),
				...cardModes(id, () => (deskOpen = true)).map((row) => (row.id === 'hemingway' && plainOn ? { ...row, on: false, disabled: true } : row)),
				{ id: 'plain', label: 'Plain Text Mode', icon: 'code', group: 'modes', on: plainOn, run: () => setPlain(!plainOn) },
				{ id: 'teleprompter', label: 'Teleprompter', icon: 'presentation', group: 'timer', run: () => openPrompter() },
				...timerRows(),
				{ id: 'export', label: 'Export Note', icon: 'download', group: 'note', run: () => void exportNote() },
				{ id: 'print', label: 'Print…', icon: 'printer', group: 'note', run: () => void printNote() },
				{ id: 'move', label: 'Move to…', icon: 'folder-input', group: 'note', run: () => commands.run('note.move') },
				{ id: 'trash', label: 'Move to Trash', icon: 'trash-2', group: 'trash', destructive: true, run: () => commands.run('note.delete') },
			]
		},
	)
	/** The open note's word count, from the editor. */
	const words = $derived<WordCount | null>(view?.words ?? null)
	// A phone has no status bar: the counts are in Note Info and the timer in the three-dot menu.
	const statusShown = $derived(!!session && writingSetting.view.statusBar && !writingModes.focus && !narrow)

	// Plugins: the side pane's tabs, and their commands and settings.
	const timer = makeTimer(
		() => paperId,
		() => toaster.success('Time’s up. Nice work.'),
	)
	// Compare: a version of the open note beside it, in the note's pane (CompareView), till it's
	// closed or that pane shows another note. Its pane, not the active one: a split beside it keeps it.
	let comparing = $state<{ group: string; id: string; name: string; mode: CompareMode; old: string | null } | null>(null)
	$effect(() => {
		if (comparing && views.get(comparing.group)?.session?.id !== comparing.id) comparing = null
	})
	async function restoreVersion(name: string) {
		const id = comparing?.id
		await history.restore(name, `Before restoring ${versionTime(timeOf(name))}`)
		if (comparing?.id === id) comparing = null
		toaster.success('Version restored. The text it replaced is saved as a snapshot.')
	}
	async function saveSnapshot() {
		// A Notes workspace's note: a version of its row's page (Page History lists it).
		if (notesShape) {
			if (blockTree.current && (await blockTree.snapshot(blockTree.current))) toaster.success('Snapshot saved')
			return
		}
		const r = await history.snapshot()
		if (r) toaster.success('Snapshot saved')
	}
	const pluginApp: PluginApp = {
		ws,
		get note() {
			return note
		},
		get session() {
			return session
		},
		get page() {
			return session?.page ?? null
		},
		get editor() {
			return plainOn ? null : editor
		},
		get section() {
			return section
		},
		set section(p) {
			if (view) view.section = p
		},
		timer,
		history,
		tags,
		showPage() {},
		compare(name) {
			if (!session) return
			void saveNow()
			comparing = { group: tabs.layout.activeId, id: session.id, name, mode: 'diff', old: null }
			if (narrow) void showNote()
		},
		run: (id) => commands.run(id),
	}

	/** Runs a file action, says what went wrong if it fails, and offers Undo for what it did. */
	async function act(what: () => Promise<{ step: FileStep; message: string } | null>) {
		try {
			const s = session
			const done = s ? await s.hold(what) : await what()
			if (!done) return
			const { step, message } = done
			const entry: Entry = history.file(message, step)
			toaster.success(message + linksSaid(step, '. '), { action: { label: 'Undo', undo: true, onClick: () => history.undoEntry(entry) } })
		} catch (e) {
			toaster.error((e as Error).message ?? String(e))
		}
	}

	// The Trash.
	let trashOpen = $state(false)
	// Either Trash dialog loads the first time one opens.
	let trashSeen = $state(false)
	$effect.pre(() => void ((trashOpen || pageTrashOpen) && (trashSeen = true)))
	async function restoreTrashed(t: Trashed) {
		const { id, step } = await ws.restore(t)
		const message = `Restored ${t.name || 'Untitled'}`
		const entry: Entry = history.file(message, step)
		toaster.success(message, { action: { label: 'Undo', undo: true, onClick: () => history.undoEntry(entry) } })
		if (t.what === 'note') {
			const n = ws.notes.find((x) => x.id === id)
			if (n) (ws.pickFolder(n.folder), (ws.note = id), void showNote())
		} else if (t.what === 'folder') pickFolder(id)
	}
	/**
	 * A note's picture deleted from its menu: its file goes to the Trash (Undo there puts it back;
	 * ⌘Z in the note puts the picture back in the page). False when it wasn't moved.
	 */
	async function trashFile(id: string): Promise<boolean> {
		try {
			const step = await ws.trash(id, 'file')
			const message = `Moved ${baseName(splitId(id).path)} to the Trash`
			const entry: Entry = history.file(message, step)
			toaster.success(message, { action: { label: 'Undo', undo: true, onClick: () => history.undoEntry(entry) } })
			return true
		} catch (e) {
			toaster.error((e as Error).message ?? String(e))
			return false
		}
	}

	/** A pick in the sidebar shows its notes: the list opens again if it was hidden (a phone pushes it). */
	function openList() {
		notesOpen = true
		showList()
	}
	function pickSpecial(which: 'all' | 'bookmarks') {
		ws.pickSpecial(which)
		notesOpen = true
	}

	// Folders.
	function pickFolder(id: string, fromKeys = false) {
		ws.pickFolder(id)
		// The tree holds the folder's notes: no list to show.
		if (app.treeNotes) return
		openList()
		if (fromKeys) void tick().then(() => noteList?.focus())
	}
	function pickTag(id: string, fromKeys = false) {
		ws.pickTag(id)
		openList()
		if (fromKeys) void tick().then(() => noteList?.focus())
	}
	async function newFolder(parent = ws.folder) {
		if (!parent || !writable(parent)) return
		try {
			const { id, step } = await ws.newFolder(parent)
			history.file('New Folder', step)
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
	const trashFolderNow = (id: string) => act(async () => {
		const name = ws.folders.find((f) => f.id === id)?.name
		return { step: await ws.trash(id, 'folder'), message: `Moved ${name} to the Trash` }
	})
	/** A folder with many notes in it, or files the app doesn't show, is asked about first. */
	let trashAsk = $state<TrashAsk | null>(null)
	let closeAsk = $state<CloseAsk | null>(null)

	// Workspaces: the switcher at the top of the sidebar, and New, Rename and Remove Workspace.
	let workspaceAsk = $state<WorkspaceAsk | null>(null)
	let removeAsk = $state(false)
	/** Saves the open notes and reloads the window into another workspace. */
	async function switchWorkspace(id: string) {
		await saveNow().catch(() => {})
		workspaces.choose(id)
		location.reload()
	}
	/** A first visit picked Notes or Block Tree: the one workspace becomes that, and the window reloads into it. */
	function firstKind(kind: WorkspaceKind) {
		workspaces.setKind(workspaces.current, kind)
		location.reload()
	}
	function createWorkspace(name: string, kind: WorkspaceKind) {
		void switchWorkspace(workspaces.add(name, kind).id)
	}
	/** Download Backup: the database workspace as one `.parasol` file. */
	async function downloadBackup() {
		try {
			await saveNow()
			const file = await backupVault()
			const sent = await deliver(file, file.name)
			if (sent === 'downloaded') toaster.success('Backup downloaded', { description: file.name })
			else if (typeof sent === 'object') toaster.show({ status: 'info', title: 'Backup ready', action: { label: 'Share', onClick: () => void sent.tap() } })
		} catch (e) {
			toaster.error((e as Error).message)
		}
	}
	/** Restore from Backup: the file comes back as a new workspace, which the window switches to. */
	let restorePick = $state<HTMLInputElement>()
	async function restoreFrom(file: File | undefined) {
		if (!file) return
		try {
			void switchWorkspace(await restoreBackup(file))
		} catch (e) {
			toaster.error((e as Error).message)
		}
	}
	/**
	 * Takes the current workspace off the list: its folders are forgotten here, their notes stay. A
	 * database workspace's notes are deleted with it.
	 */
	async function removeWorkspace() {
		removeAsk = false
		const id = workspaces.current
		if (inVault()) await deleteDatabase(id).catch(() => {})
		for (const r of await savedRoots().catch((): SavedRoot[] => [])) if ((r.workspace ?? FIRST) === id) await forgetRoot(r.id).catch(() => {})
		workspaces.remove(id)
		location.reload()
	}
	/** Close Folder. Temporary Notes lives only in this window: closing it deletes its notes, so it asks first (unless it's empty). */
	function closeFolder(id: string): void {
		const root = ws.roots.find((r) => r.id === id)
		const notes = ws.notes.filter((n) => ws.rootOf(n.id)?.id === id).length
		if (root?.kind !== 'session' || notes === 0) return void closeRoot(ws, id)
		closeAsk = { notes, exportFirst: () => void exportFolder(`${id}:`), go: () => void closeRoot(ws, id) }
	}
	async function trashFolder(id: string): Promise<void> {
		const name = ws.folders.find((f) => f.id === id)?.name ?? 'Folder'
		let inside: Awaited<ReturnType<typeof ws.contents>>
		try {
			inside = await ws.contents(id)
		} catch (e) {
			toaster.error((e as Error).message)
			return
		}
		if (inside.other === 0 && inside.notes <= 20 && inside.folders <= 5) return void trashFolderNow(id)
		trashAsk = { name, ...inside, go: () => void trashFolderNow(id) }
	}

	// Notes.
	/** Where New Note puts a note: the folder shown, or with a tag shown, the default folder. */
	function newNoteFolder(): string | null {
		if (ws.inFolder) return writable(ws.folder) ? ws.folder : null
		const pick = app.defaultFolder && ws.folders.some((f) => f.id === app.defaultFolder) ? app.defaultFolder : null
		return pick && writable(pick) ? pick : (ws.folders.find((f) => f.parent === null && writable(f.id))?.id ?? null)
	}
	/** A note New Note just made: its title takes the caret once it's drawn. */
	let freshNote = $state<string | null>(null)
	async function newNote() {
		const at = newNoteFolder()
		if (!at) return
		try {
			const { id, step } = await ws.newNote(at)
			history.file('New Note', step)
			freshNote = id
			if (ws.tag) ws.pickFolder(at)
			else if (ws.special === 'bookmarks') bookmarks.toggle(id)
			ws.note = id
			void showNote()
		} catch (e) {
			toaster.error((e as Error).message)
		}
	}
	// Exports read the files: what's typed goes to them first.
	async function exportFolder(id: string) {
		await saveNow()
		await exportFolderNow(ws, id)
	}
	/** Print / Save as PDF: the note's page alone (the kit's printPage), with its word count and reading time at the end. */
	async function printNote() {
		const row = rowPage()
		if (row) {
			await printPage({ host: row.querySelector<HTMLElement>('[data-print-page]') ?? undefined, footer: null })
			return
		}
		await saveNow()
		const page = activePage()
		await printPage({ host: page?.querySelector<HTMLElement>('[data-print-page]') ?? undefined, footer: words ? { words: words.words, wpm: reading.current } : null })
	}
	async function exportNote() {
		await saveNow()
		await exportNoteNow(ws, ws.note)
	}
	async function exportAllNotes() {
		await saveNow()
		await exportAllNow(ws)
	}
	const moveNote = (id: string, into: string) => act(async () => {
		const r = await ws.moveInto(id, into, 'note')
		return r && { step: r.step, message: `Moved to ${ws.folders.find((f) => f.id === into)?.name}` }
	})
	const trashNote = (id: string) => act(async () => {
		const title = ws.notes.find((n) => n.id === id)?.title
		return { step: await ws.trash(id, 'note'), message: `Moved ${title || 'Untitled'} to the Trash` }
	})
	/** A note picked in the folder tree. */
	function openFromTree(id: string, fromKeys: boolean) {
		ws.note = id
		openNote(id, fromKeys)
	}
	function openNote(_id: string, fromKeys: boolean) {
		void showNote()
		// The new note's page is drawn once it has loaded (NoteViews keeps the one before till then).
		if (fromKeys) void tick().then(() => views.settled()).then(tick).then(() => activePage()?.querySelector<HTMLElement>('[contenteditable]')?.focus())
	}

	// Roots.
	async function addFolder() {
		if (!canPickFolders()) {
			toaster.error(`${workspaces.onDevice ? 'The phone app' : 'This browser'} can’t open folders. Bring notes in with Import Notes… instead.`)
			return
		}
		await openFolder(ws)
	}
	async function unlock(id: string) {
		if (!(await unlockRoot(ws, id))) toaster.error('Parasol Writer needs leave to edit that folder.')
	}

	// The installed app.
	/** Notes opened from Finder or Explorer: shown when they're in a folder that's open here. */
	async function openFiles(files: FileSystemFileHandle[]): Promise<void> {
		// A backup opened from the Finder or Explorer restores as a new workspace.
		const backup = files.find((f) => f.name.toLowerCase().endsWith('.parasol'))
		if (backup) return void restoreFrom(await backup.getFile())
		for (const file of files) {
			let found: string | null = null
			for (const r of ws.roots) {
				const path = r.fs?.resolve ? await r.fs.resolve(file) : null
				if (path) {
					found = idOf(r.id, path)
					break
				}
			}
			if (found) {
				await ws.refresh(splitId(found).root)
				goToNote(found)
			} else
				toaster.show({
					status: 'info',
					title: `“${file.name}” isn’t in a folder you’ve opened`,
					description: 'Open its folder to edit it here.',
					action: { label: 'Open Folder…', onClick: () => void addFolder() },
				})
		}
	}

	/** A note as a palette row, with its preview: where it is, the matched line, its facts and opening lines. */
	function noteItem(n: Note, excerpt?: string): Item {
		const where = [ws.rootOf(n.id)?.name ?? '', ...ws.pathTo(n.folder).slice(1).map((f) => f.name)].filter(Boolean).join(' › ')
		const facts: [string, string][] = [['Modified', shortDate(n.modified)]]
		if (n.tags.length) facts.push(['Tags', n.tags.join(', ')])
		return {
			id: n.id,
			label: n.title || 'Untitled',
			icon: 'lucide:file-text',
			hint: ws.pathTo(n.folder).map((f) => f.name).join(' › '),
			current: n.id === ws.note,
			preview: {
				title: n.title || 'Untitled',
				icon: 'lucide:file-text',
				where,
				text: excerpt,
				facts,
				// Its opening lines, from the text already in memory: at hand, so it shows in the same frame.
				load: () => ({ body: ws.linesOf(n.id).slice(0, 12).join('\n') }),
			},
			run: () => goToNote(n.id),
		}
	}

	/** Search Pages' rows (a Block Tree): each page, with the pages above it. */
	function pageItem(id: string, excerpt?: string): Item {
		const row = rowOf(id)
		const where = (row ? blockTree.path(row.db) : blockTree.path(id).slice(0, -1)).map((n) => n.title || 'Untitled').join(' › ')
		return { id, label: blockTree.title(id), icon: blockTree.isDatabase(id) ? 'lucide:database' : 'lucide:file-text', hint: where, current: id === blockTree.current, ...(excerpt && { preview: { title: blockTree.title(id), icon: 'lucide:file-text', where, text: excerpt } }), run: () => blockTree.go(id) }
	}

	/** A page's row with its text previewed (Recent Pages…, Favorites…), as Search's rows. */
	const previews = $state<Record<string, string>>({})
	function pagePreviewItem(id: string): Item {
		if (!(id in previews)) {
			previews[id] = ''
			void blockTree.doc(id).then((doc) => (previews[id] = blocksOf(doc).map((b) => b.text).filter(Boolean).join('\n').slice(0, 600)))
		}
		return pageItem(id, previews[id] || ' ')
	}
	/** The page Move to… moves: the one its menu asked for, else the page in front. */
	let moving = $state<string | null>(null)
	blockTree.askMove = (id) => ((moving = id), commands.run('page.moveTo'))
	blockTree.askFocus = () => commands.run('mode.focus')
	$effect(() => {
		if (!paletteOpen) moving = null
	})
	/** Move to…'s rows: the top level, then every page the page can go inside (not itself, nor a page inside it). */
	function moveRows(): Item[] {
		const id = moving ?? blockTree.active
		if (!id) return []
		const done = (to: string | null) => {
			if (blockTree.moveInto(id, to)) toaster.success(`Moved “${blockTree.title(id)}” to ${to ? `“${blockTree.title(to)}”` : 'the top level'}`)
		}
		const inside = (p: string) => blockTree.path(p).some((n) => n.id === id)
		return [
			{ id: 'move:top', label: 'Top Level', icon: 'lucide:list-tree', hint: 'Not inside any page', current: blockTree.get(id)?.parent === null, run: () => done(null) },
			...blockTree.tree
				.all()
				.filter((n) => !blockTree.tree.isTrashed(n.id) && !inside(n.id))
				.map((n): Item => ({ ...pageItem(n.id), id: `move:${n.id}`, current: blockTree.get(id)?.parent === n.id, run: () => done(n.id) })),
		]
	}

	/** Go to Tab…'s rows: every open tab, in reading order, each previewed; the one in front checked. */
	function tabRows(): Item[] {
		const many = T.layout.groups.length > 1
		return T.layout.groups.flatMap((g, gi) =>
			g.tabs.tabs.map((t): Item => {
				const go = () => {
					g.tabs.select(t.id)
					T.layout.focus(g.id)
				}
				const current = g.id === T.layout.group.id && g.tabs.active === t.id
				const hint = many ? `Group ${gi + 1}` : undefined
				if (blocks) return { ...pageItem(t.doc), id: `${g.id}/${t.id}`, hint, current, run: go }
				const id = noteOfTab(t.doc)
				const n = id ? ws.notes.find((x) => x.id === id) : undefined
				if (n) return { ...noteItem(n), id: `${g.id}/${t.id}`, hint, current, run: go }
				const shown = tabItem(t.doc)
				const f = tabOf(t.doc)?.kind === 'file' ? files.get(tabOf(t.doc)!.id) : null
				const label = shown?.label ?? 'Untitled'
				return {
					id: `${g.id}/${t.id}`,
					label,
					icon: shown?.icon ?? 'lucide:file',
					hint,
					current,
					preview: f ? { title: f.name, icon: KIND_ICON[f.kind], where: files.placeOf(f), facts: [['Modified', shortDate(f.modified)]] } : { title: label },
					run: go,
				}
			}),
		)
	}

	/** What leads the command bar with nothing typed, under Suggested (Raycast's): those that can run now. */
	// The command bar's Suggested rows, for where you are: Go to Tab… only with tabs to go to, and
	// Change Paper Background… only on a note in Paper Mode.
	const suggested = $derived(blocks ? ['page.open', ...(blockTree.recents(1).length ? ['page.recent'] : []), ...(blockTree.favorites().length ? ['page.favorites'] : []), 'page.new', 'page.newInside', ...(paperOn ? ['paper.background'] : [])] : [
		'note.open',
		...(tabs.count > 1 ? ['tab.go'] : []),
		'note.new',
		...(session && paperOn && !plainOn ? ['paper.background'] : []),
	])
	// Every command, once.
	const commands = new ActionRegistry().register(
		{ id: 'app.palette', label: 'Search commands', group: 'App', keys: ['Mod+K'], hidden: true, inFields: true, run: () => ((paletteAt = null), (paletteOpen = !paletteOpen)) },
		{ id: 'note.new', label: 'New Note', group: 'Notes', icon: 'lucide:file-plus', keys: ['Mod+Alt+N'], inFields: true, enabled: () => !!newNoteFolder(), run: () => void newNote() },
		// A Block Tree's pages (src/panes/blocks): their own commands, on the notes' keys.
		{ id: 'page.new', label: notesShape ? 'New Note' : 'New Page', group: 'Pages', icon: 'lucide:file-plus', keys: ['Mod+Alt+N'], inFields: true, enabled: () => blocks && blockTree.status === 'ready', run: newPage },
		{ id: 'page.newInside', label: 'New Page Inside', group: 'Pages', icon: 'lucide:file-plus-2', aliases: ['sub-page', 'subpage', 'child page'], enabled: () => blocks && !notesShape && !!blockTree.currentPage, run: () => void blockTree.add(blockTree.currentPage) },
		{
			id: 'page.open',
			label: notesShape ? 'Search Notes' : 'Search Pages',
			group: 'Pages',
			icon: 'lucide:search',
			keys: ['Mod+P'],
			inFields: true,
			aliases: ['open page', 'find page', 'go to page', 'quick open', 'open note', 'find note'],
			enabled: () => blocks && blockTree.status === 'ready',
			// A Notes workspace lists its notes and rows (what opens), then its folders and databases.
			page: (): Item[] => [...(notesShape ? blockTree.rowKeys() : []), ...blockTree.tree.all().filter((n) => !blockTree.tree.isTrashed(n.id)).map((n) => n.id)].map((id) => pageItem(id)),
			// A Notes workspace's notes come best match first (the vault's index), then anything else named so; a Block Tree's pages by title first, then by text. Each once.
			search: async (q: string): Promise<Item[]> => {
				const has = q.trim().toLowerCase()
				const rows = notesShape ? blockTree.rowKeys().filter((k) => blockTree.title(k).toLowerCase().includes(has)).slice(0, 30) : []
				const titled = [...rows, ...blockTree.service.search(q, 30).map((p) => p.id)]
				const hits = (await blockTree.search(q, { pages: !notesShape })).hits.filter((h) => rowOf(h.id) || (blockTree.tree.has(h.id) && !blockTree.tree.isTrashed(h.id)))
				const inTitle = new Set(titled)
				const found = hits.map((h) => ({ id: h.id, item: pageItem(h.id, inTitle.has(h.id) ? undefined : h.snippet) }))
				if (!notesShape) return [...titled.map((id) => pageItem(id)), ...found.filter((h) => !inTitle.has(h.id)).map((h) => h.item)]
				const had = new Set(hits.map((h) => h.id))
				return [...found.map((h) => h.item), ...titled.filter((id) => !had.has(id)).map((id) => pageItem(id))]
			},
			run: () => ((paletteAt = 'page.open'), (paletteOpen = true)),
		},
		{ id: 'page.newDatabase', label: 'New Database', group: 'Pages', icon: 'lucide:database', aliases: ['table', 'board'], enabled: () => blocks && (!notesShape || NOTES_DATABASES) && blockTree.status === 'ready', run: () => blockTree.go(blockTree.newDatabase(null, { title: 'Untitled Database' })) },
		{ id: 'page.samples', label: 'Add Sample Databases', group: 'Pages', icon: 'lucide:flask-conical', aliases: ['tasks', 'pokemon', 'demo', 'example'], enabled: () => blocks && (!notesShape || NOTES_DATABASES) && blockTree.status === 'ready', run: () => void blockTree.addSamples() },
		{ id: 'page.back', label: 'Back', group: 'Pages', icon: 'lucide:arrow-left', keys: ['Mod+['], inFields: true, enabled: () => blocks && blockTree.canGo(-1), run: () => blockTree.travel(-1) },
		{ id: 'page.forward', label: 'Forward', group: 'Pages', icon: 'lucide:arrow-right', keys: ['Mod+]'], inFields: true, enabled: () => blocks && blockTree.canGo(1), run: () => blockTree.travel(1) },
		{
			id: 'page.recent',
			label: 'Recent Pages…',
			group: 'Pages',
			icon: 'lucide:clock',
			aliases: ['recents', 'history', 'last opened'],
			enabled: () => blocks && blockTree.recents(1).length > 0,
			page: (): Item[] => blockTree.recents(30).map((id) => pagePreviewItem(id)),
			run: () => ((paletteAt = 'page.recent'), (paletteOpen = true)),
		},
		{
			id: 'page.favorites',
			label: 'Favorites…',
			group: 'Pages',
			icon: 'lucide:star',
			aliases: ['starred', 'pinned'],
			enabled: () => blocks && blockTree.favorites().length > 0,
			page: (): Item[] => blockTree.favorites().map((n) => pagePreviewItem(n.id)),
			run: () => ((paletteAt = 'page.favorites'), (paletteOpen = true)),
		},
		{
			id: 'page.favorite',
			label: 'Add to Favorites',
			labelNow: () => (blockTree.active && blockTree.isFavorite(blockTree.active) ? 'Remove from Favorites' : 'Add to Favorites'),
			group: 'Pages',
			icon: 'lucide:star',
			enabled: () => blocks && !!blockTree.active,
			run: () => blockTree.active && blockTree.setFavorite(blockTree.active, !blockTree.isFavorite(blockTree.active)),
		},
		{
			id: 'page.moveTo',
			label: 'Move to…',
			group: 'Pages',
			icon: 'lucide:corner-up-right',
			aliases: ['move page', 'change parent'],
			enabled: () => blocks && !!(moving ?? blockTree.active),
			page: (): Item[] => moveRows(),
			run: () => ((moving ??= blockTree.active), (paletteAt = 'page.moveTo'), (paletteOpen = true)),
		},
		{ id: 'page.export', label: notesShape ? 'Export Note' : 'Export Page', group: 'Pages', icon: 'lucide:download', aliases: ['Download', 'Markdown', 'Save as'], enabled: () => blocks && (notesShape ? blockTree.isNote(blockTree.current) : !!blockTree.currentPage), run: () => void (notesShape ? blockTree.exportNotes(blockTree.current) : blockTree.exportMarkdown(blockTree.currentPage)) },
		{ id: 'page.exportAll', label: notesShape ? 'Export All Notes' : 'Export All Pages', group: 'Pages', icon: 'lucide:archive', aliases: ['Download', 'Markdown', 'Zip'], enabled: () => blocks && blockTree.status === 'ready', run: () => void (notesShape ? blockTree.exportNotes(null) : blockTree.exportMarkdown(null)) },
		{ id: 'page.trash', label: 'Move Page to Trash', group: 'Pages', icon: 'lucide:trash-2', enabled: () => blocks && !!blockTree.currentPage, run: () => blockTree.currentPage && blockTree.trash(blockTree.currentPage) },
		{ id: 'note.export', label: 'Export Note', group: 'Notes', icon: 'lucide:download', aliases: ['Download', 'Markdown', 'Save as'], enabled: () => !!ws.note, run: () => void exportNote() },
		{ id: 'note.import', label: 'Import Notes…', group: 'Notes', icon: 'lucide:file-up', aliases: ['Upload', 'Markdown', 'Zip', 'Open file'], enabled: () => (notesShape ? blockTree.status === 'ready' : ws.roots.some((r) => r.fs)), run: () => void (notesShape ? blockTree.importNotes() : importNow(ws)) },
		{ id: 'note.exportAll', label: 'Export All Notes', group: 'Notes', icon: 'lucide:archive', aliases: ['Download', 'Zip', 'Backup'], enabled: () => ws.roots.some((r) => r.fs), run: () => void exportAllNotes() },
		{
			id: 'note.open',
			label: 'Search Notes',
			group: 'Notes',
			icon: 'lucide:search',
			keys: ['Mod+P'],
			inFields: true,
			aliases: ['open note', 'find note', 'go to note', 'quick open'],
			enabled: () => !blocks,
			page: (): Item[] => [...ws.notes].sort((a, b) => b.modified - a.modified).map((n) => noteItem(n)),
			// What's typed searches titles, tags and every note's text (held in memory, so no wait).
			search: (q: string): Item[] => searchNotes(ws.notes, (id) => ws.linesOf(id), q).map((f) => noteItem(f.note, f.excerpt)),
			run: () => ((paletteAt = 'note.open'), (paletteOpen = true)),
		},
		{
			id: 'note.move',
			label: 'Move to…',
			group: 'Notes',
			icon: 'lucide:folder-input',
			aliases: ['move note'],
			enabled: () => (notesShape ? !!noteRow() : !!note && writable(note.id)),
			page: (): Item[] => {
				const key = noteRow()
				if (key) return blockTree.folders().filter((f) => f.id !== rowOf(key)?.db).map((f) => ({ id: f.id, label: f.title || 'Untitled', icon: blockTree.iconOf(f), hint: blockTree.path(f.id).slice(0, -1).map((n) => n.title || 'Untitled').join(' › '), run: () => void blockTree.moveNote(key, f.id) }))
				return ws.folders
					.filter((f) => note && f.root === note.root && f.id !== note.folder)
					.map((f) => ({ id: f.id, label: f.name, icon: folderIcon(ws, f), hint: ws.pathTo(f.parent).map((x) => x.name).join(' › '), run: () => note && void moveNote(note.id, f.id) }))
			},
			pageSearched: false,
			run: () => ((paletteAt = 'note.move'), (paletteOpen = true)),
		},
		{ id: 'app.install', label: 'Install App', group: 'App', icon: 'lucide:download', enabled: () => offline.installable || canAddToHomeScreen(), run: () => (offline.installable ? void offline.install() : showInstallHint({ again: true })) },
		{ id: 'app.update', label: 'Reload to Update', group: 'App', icon: 'lucide:refresh-cw', enabled: () => offline.updateReady, run: () => void offline.update() },
		{ id: 'edit.undo', label: 'Undo', labelNow: () => history.undoLabel, group: 'Edit', icon: 'lucide:undo-2', keys: ['Mod+Z'], enabled: () => history.canUndo, run: () => history.undo() },
		{ id: 'edit.redo', label: 'Redo', labelNow: () => history.redoLabel, group: 'Edit', icon: 'lucide:redo-2', keys: ['Mod+Shift+Z'], enabled: () => history.canRedo, run: () => history.redo() },
		{ id: 'note.back', label: 'Back', group: 'Notes', icon: 'lucide:arrow-left', aliases: ['Previous note', 'History'], keys: ['Mod+['], inFields: true, enabled: () => nav.canBack(noteExists), run: () => walk('back') },
		{ id: 'note.forward', label: 'Forward', group: 'Notes', icon: 'lucide:arrow-right', aliases: ['Next note', 'History'], keys: ['Mod+]'], inFields: true, enabled: () => nav.canForward(noteExists), run: () => walk('forward') },
		{ id: 'note.print', label: 'Print…', group: 'Notes', icon: 'lucide:printer', aliases: ['Save as PDF', 'PDF', 'Export PDF'], enabled: () => !!session || (notesShape && !!rowOf(blockTree.current)), run: () => void printNote() },
		{ id: 'note.snapshot', label: 'Save Snapshot', group: 'Notes', icon: 'lucide:camera', aliases: ['Version', 'Checkpoint', 'History'], enabled: () => !!session || (notesShape && !!rowOf(blockTree.current)), run: () => void saveSnapshot() },
		{ id: 'note.save', label: 'Save', group: 'Notes', icon: 'lucide:save', keys: ['Mod+S'], inFields: true, enabled: () => !!session, run: () => void saveNow() },
		{
			id: 'mode.plain',
			label: 'Plain Text Mode',
			labelNow: () => (plainOn ? 'Turn Off Plain Text Mode' : 'Plain Text Mode'),
			group: 'Writing',
			icon: 'lucide:code',
			aliases: ['markdown', 'source mode'],
			keys: [MODE_KEYS.plain],
			inFields: true,
			enabled: () => !!session,
			run: () => setPlain(!plainOn),
		},
		{ id: 'view.fullscreen', label: 'Enter Full Screen', labelNow: () => (fullScreen.on ? 'Exit Full Screen' : 'Enter Full Screen'), group: 'View', icon: 'lucide:maximize', aliases: ['fullscreen', 'full screen', 'present'], keys: [MODE_KEYS.fullScreen], inFields: true, enabled: () => fullScreen.can && !narrow, run: () => void fullScreen.toggle() },
		{ id: 'mode.focus', label: 'Focus Mode', labelNow: () => (writingModes.focus ? 'Turn Off Focus Mode' : 'Focus Mode'), group: 'Writing', icon: 'lucide:focus', keys: [MODE_KEYS.focus], inFields: true, enabled: () => !narrow, run: () => setMode('focus', !writingModes.focus) },
		{ id: 'mode.hemingway', label: 'Hemingway Mode', labelNow: () => (hemingwayOn ? 'Turn Off Hemingway Mode' : 'Hemingway Mode'), group: 'Writing', icon: 'lucide:feather', aliases: ['no backspace', 'forward only'], keys: [MODE_KEYS.hemingway], inFields: true, enabled: () => !!paperId && !plainOn, run: () => setMode('hemingway', !hemingwayOn) },
		{ id: 'mode.paper', label: 'Paper Mode', labelNow: () => (paperOn ? 'Turn Off Paper Mode' : 'Paper Mode'), group: 'Writing', icon: 'lucide:file-text', aliases: ['sheet', 'desk'], keys: [MODE_KEYS.paper], inFields: true, enabled: () => !!paperId, run: () => setMode('paper', !paperOn) },
		{
			id: 'paper.background',
			label: 'Change Paper Background…',
			group: 'Writing',
			icon: 'lucide:image',
			aliases: ['desk', 'paper background', 'wallpaper', 'picture'],
			enabled: () => !!paperId && !plainOn,
			// The note's own desk picture: Paper Mode comes on for it if it's off, so the choice shows.
			run: () => {
				if (!paperId) return
				if (!paperOn) setMode('paper', true)
				deskFor = paperId
				deskOpen = true
			},
		},
		{ id: 'mode.teleprompter', label: 'Teleprompter', group: 'Writing', icon: 'lucide:presentation', aliases: ['read aloud', 'script', 'autocue'], keys: [MODE_KEYS.teleprompter], inFields: true, enabled: () => !!session || (notesShape && !!rowOf(blockTree.current)), run: () => openPrompter() },
		{ id: 'note.delete', label: 'Move Note to Trash', group: 'Notes', icon: 'lucide:trash-2', noRecent: true, enabled: () => (notesShape ? !!rowOf(blockTree.current) : !!note && writable(note.id)), run: () => (notesShape ? deleteRow() : note && void trashNote(note.id)) },
		{ id: 'folder.new', label: 'New Folder', group: 'Folders', icon: 'lucide:folder-plus', keys: ['Mod+Alt+Shift+N'], inFields: true, enabled: () => (notesShape ? blockTree.status === 'ready' : writable(ws.folder)), run: () => (notesShape ? blockTree.go(blockTree.newFolder()) : void newFolder()) },
		{ id: 'note.bookmark', label: 'Bookmark', labelNow: () => ((notesShape ? blockTree.isBookmarked(noteRow()) : bookmarks.has(note?.id)) ? 'Remove Bookmark' : 'Bookmark'), group: 'Notes', icon: 'lucide:bookmark', aliases: ['favorite', 'star', 'pin'], enabled: () => (notesShape ? !!noteRow() : !!note), run: () => (notesShape ? noteRow() && blockTree.toggleBookmark(noteRow()!) : note && bookmarks.toggle(note.id)) },
		{ id: 'view.all', label: 'All Notes', group: 'View', icon: 'lucide:files', enabled: () => !blocks || notesShape, run: () => (notesShape ? blockTree.go(blockTree.allNotes()) : pickSpecial('all')) },
		{ id: 'view.bookmarks', label: 'Bookmarks', group: 'View', icon: 'lucide:bookmark', enabled: () => !blocks || notesShape, run: () => (notesShape ? blockTree.go(BOOKMARKS) : pickSpecial('bookmarks')) },
		{ id: 'trash.open', label: 'Open Trash', group: 'Notes', icon: 'lucide:trash', aliases: ['deleted', 'restore', 'recycle bin', 'bin'], enabled: () => blocks || ws.roots.some((r) => r.fs), run: () => (blocks ? (pageTrashOpen = true) : (trashOpen = true)) },
		{ id: 'folder.open', label: 'Open Folder…', group: 'Folders', icon: 'lucide:folder-input', keys: ['Mod+O'], inFields: true, enabled: () => canPickFolders() && !inVault(), run: () => void addFolder() },
		{ id: 'folder.private', label: `Keep Notes ${workspaces.kept(true)}`, group: 'Folders', icon: 'lucide:database', enabled: () => !inVault() && !ws.roots.some((r) => r.kind === 'private'), run: () => void openPrivate(ws).catch(() => toaster.error(PRIVATE_WINDOW)) },
		{ id: 'workspace.new', label: 'New Workspace…', group: 'Workspaces', icon: 'lucide:plus', aliases: ['vault', 'space'], run: () => (workspaceAsk = { mode: 'new' }) },
		{ id: 'workspace.backup', label: 'Download Backup', group: 'Workspaces', icon: 'lucide:download', enabled: () => inVault(), run: () => void downloadBackup() },
		{ id: 'workspace.restore', label: 'Restore from Backup…', group: 'Workspaces', icon: 'lucide:upload', aliases: ['import', 'parasol'], run: () => restorePick?.click() },
		{ id: 'workspace.sync', label: 'Sync Now', group: 'Workspaces', icon: 'lucide:refresh-cw', aliases: ['cloud', 'upload'], enabled: () => sync.on, run: () => void sync.now() },
		{ id: 'workspace.rename', label: 'Rename Workspace…', group: 'Workspaces', icon: 'lucide:pencil', run: () => (workspaceAsk = { mode: 'rename', id: workspaces.current, name: workspaces.info.name }) },
		...workspaces.list.filter((w) => w.id !== workspaces.current).map((w) => ({ id: `workspace.go.${w.id}`, label: `Switch to ${w.name}`, group: 'Workspaces', icon: 'lucide:arrow-left-right', run: (): void => void switchWorkspace(w.id) })),
		{ id: 'folder.rename', label: 'Rename Folder', group: 'Folders', icon: 'lucide:pencil', enabled: () => !!folder && folder.parent !== null && writable(folder.id), run: () => folder && ((sidebarMode = 'open'), (renaming = folder.id)) },
		{ id: 'folder.delete', label: 'Move Folder to Trash', group: 'Folders', icon: 'lucide:trash-2', noRecent: true, enabled: () => !!folder && folder.parent !== null && writable(folder.id), run: () => folder && void trashFolder(folder.id) },
		{
			id: 'folder.go',
			label: 'Go to Folder…',
			group: 'Folders',
			icon: 'lucide:folder',
			enabled: () => !blocks || notesShape,
			page: (): Item[] =>
				notesShape
					? blockTree.folders().map((f) => ({ id: f.id, label: f.title || 'Untitled', icon: blockTree.iconOf(f), hint: blockTree.path(f.id).slice(0, -1).map((n) => n.title || 'Untitled').join(' › '), current: f.id === blockTree.listShown(), run: () => blockTree.go(f.id) }))
					: ws.folders.map((f) => ({ id: f.id, label: f.name, icon: folderIcon(ws, f), hint: ws.pathTo(f.parent).map((x) => x.name).join(' › '), current: f.id === ws.folder, run: () => goToFolder(f.id) })),
			run: () => ((paletteAt = 'folder.go'), (paletteOpen = true)),
		},
		{
			id: 'tag.go',
			label: 'Go to Tag…',
			group: 'Tags',
			icon: 'lucide:hash',
			enabled: () => (notesShape ? blockTree.tags().length > 0 : ws.tags.length > 0),
			page: (): Item[] =>
				notesShape
					? blockTree.tags().map((t) => ({ id: t.id, label: t.label, icon: blockTree.tagIcon(t.id), current: TAG + t.id === blockTree.listShown(), run: () => blockTree.go(TAG + t.id) }))
					: ws.tags.map((t) => ({ id: t.id, label: t.label, icon: icons.tag(t.id), current: t.id === ws.tag, run: () => pickTag(t.id) })),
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
		{ id: 'view.notes', label: 'Show or Hide Notes List', labelNow: () => ((notesShape ? blockTree.listOpen.current : notesOpen) ? 'Hide Notes List' : 'Show Notes List'), group: 'View', icon: 'lucide:list', keys: ['Mod+Alt+\\'], inFields: true, enabled: () => notesShape || (!blocks && !treeOnly), run: () => notesShape ? void (blockTree.listOpen.current = !blockTree.listOpen.current) : (notesOpen = !notesOpen) },
		{ id: 'view.side', label: 'Show or Hide Side Pane', labelNow: () => ((narrow ? sideSheet : sideOpen) ? 'Hide Side Pane' : 'Show Side Pane'), group: 'View', icon: 'lucide:panel-right', keys: ['Mod+Shift+\\'], inFields: true, run: () => (narrow ? (sideSheet ? (sideSheet = false) : openSide()) : (sideOpen = !sideOpen)) },
		{ id: 'tab.new', label: 'New Tab', group: 'Tabs', icon: 'lucide:plus', keys: ['Mod+T'], inFields: true, enabled: () => blocks && !notesShape && blockTree.status === 'ready', run: () => blockTree.newTab() },
		{ id: 'tab.close', label: 'Close Tab', group: 'Tabs', icon: 'lucide:x', keys: ['Mod+W'], inFields: true, enabled: () => T.has, run: () => void T.close() },
		{ id: 'tab.closeOthers', label: 'Close Other Tabs', group: 'Tabs', icon: 'lucide:x', enabled: () => T.layout.group.tabs.tabs.length > 1, run: () => void T.closeOthers() },
		{ id: 'tab.reopen', label: 'Reopen Closed Tab', group: 'Tabs', icon: 'lucide:rotate-ccw', enabled: () => T.closed.length > 0, run: () => void T.reopen() },
		// Chrome's and VS Code's keys: ⌃Tab where the browser lets it through (the installed app), ⌘⌥→ too.
		{ id: 'tab.next', label: 'Next Tab', group: 'Tabs', icon: 'lucide:arrow-right', keys: ['Ctrl+Tab', 'Mod+Alt+ArrowRight'], inFields: true, enabled: () => T.layout.group.tabs.tabs.length > 1, run: () => T.step(1) },
		{ id: 'tab.previous', label: 'Previous Tab', group: 'Tabs', icon: 'lucide:arrow-left', keys: ['Ctrl+Shift+Tab', 'Mod+Alt+ArrowLeft'], inFields: true, enabled: () => T.layout.group.tabs.tabs.length > 1, run: () => T.step(-1) },
		{
			id: 'tab.go',
			label: 'Go to Tab…',
			group: 'Tabs',
			icon: 'lucide:app-window',
			aliases: ['switch tab', 'open tabs', 'search tabs'],
			keys: ['Mod+Shift+A'],
			inFields: true,
			enabled: () => T.count > 1,
			page: (): Item[] => tabRows(),
			pageSearched: false,
			run: () => ((paletteAt = 'tab.go'), (paletteOpen = true)),
		},
		{ id: 'tab.splitRight', label: 'Split Right', group: 'Tabs', icon: 'lucide:columns-2', aliases: ['side by side', 'open to the side'], enabled: () => T.has, run: () => void T.split('right') },
		{ id: 'tab.splitDown', label: 'Split Down', group: 'Tabs', icon: 'lucide:rows-2', enabled: () => T.has, run: () => void T.split('down') },
		{ id: 'app.settings', label: 'Settings', group: 'App', icon: 'lucide:settings', keys: ['Mod+,'], inFields: true, run: () => openSettings() },
		...settingsActions(SETTINGS_PAGES, (id) => openSettings(id)).map((action) => (action.id === 'settings.focus' ? { ...action, enabled: () => !narrow } : action)),
		themeAction(theme, () => ((paletteAt = 'theme.set'), (paletteOpen = true))),
		...devActions(() => (plainOn ? null : editor)),
	)
	const plugins = new PluginHost(notesShape ? NOTES_PLUGINS : blocks ? BLOCK_PLUGINS : BUILT_IN, commands, pluginApp)
	const timerOn = $derived(plugins.on('timer'))
	// A workspace with a database keeps its sources (Settings › Sources) in it: read once it's open.
	let sourcesRead = false
	$effect(() => {
		if (sourcesRead || blockTree.status !== 'ready') return
		sourcesRead = true
		void useWorkspaceStore({ read: () => blockTree.setting('sources'), write: (v) => void blockTree.setSetting('sources', v) }).then(refreshSources)
	})
	// A phone gets the kit's Large density (bigger type and controls, for a finger); app.css takes its rows and buttons up to 44pt.
	$effect(() => {
		const shell = document.querySelector('.parasol-desktop-shell')
		// On the page too: Settings, dialogs and sheets are drawn outside the shell.
		for (const el of [shell, document.documentElement]) {
			if (narrow) el?.setAttribute('data-parasol-density', 'large')
			else el?.removeAttribute('data-parasol-density')
		}
	})
	$effect.pre(() => {
		statusTimer.current = timerOn && timerSetting.current.statusBar ? timer : undefined
		statusTimer.phone = narrow
		statusTimer.menu = timerOn && narrow ? timer : undefined
	})
	/** Code Files: which open files show in the code editor. */
	const codeOn = $derived(plugins.on('code'))
	const codeExtra = $derived(parseExtensions(codeSettings.current.extra))
	const asCode = (a: Attachment | null) => !!a && codeOn && a.kind === 'other' && isCodeFile(a.name, codeExtra)
	function tip(id: string): ShellTip {
		const key = commands.get(id)?.keys?.[0]
		return { text: commands.labelOf(id), keys: key ? bindingKeys(key, mac) : undefined }
	}
	function openSettings(page: string | null = null) {
		settingsPage = page
		settingsOpen = true
	}
	speller.openSettings = () => openSettings('spelling')
	function customizeLook() {
		settingsOpen = false
		themePage = 'look'
		themeOpen = true
	}
	/** A breadcrumb's folder: shown in the notes list (opened, if it was hidden). */
	function openCrumb(id: string) {
		notesOpen = true
		goToFolder(id)
	}
	/** Where a pane's note is: its folders, then the note (the kit's Breadcrumbs). */
	function crumbsOf(n: Note | null) {
		return n ? [...ws.pathTo(n.folder).map((f) => ({ id: f.id, label: f.name, icon: folderIcon(ws, f) })), { id: n.id, label: n.title || 'Untitled', icon: 'lucide:file-text' }] : []
	}
	const noteOf = (s: NoteSession | null) => (s ? (ws.notes.find((n) => n.id === s.id) ?? null) : null)
	/** Where the open attachment is: its folders, then the file. */
	const fileCrumbs = (a: Attachment | null) => (a ? [...ws.pathTo(a.folder).map((f) => ({ id: f.id, label: f.name, icon: folderIcon(ws, f) })), { id: a.id, label: a.name, icon: KIND_ICON[a.kind] }] : [])
	function goToFolder(id: string) {
		for (const f of ws.pathTo(id).slice(0, -1)) ws.setOpen(f.id, true)
		pickFolder(id)
	}
	// Links between notes (`@`, `[[`) and to attachments (a dropped PDF's link): each page reads them
	// from its own note, and they open in Writer's tabs.
	const linksFrom = (from: () => string | null) =>
		noteLinks({
			notes: () => ws.notes,
			from,
			openNote: (id, newTab) => (newTab ? tabs.openNew(tabKey('note', id)) : goToNote(id)),
			async openFile(id, newTab) {
				const fs = ws.rootOf(id)?.fs
				if (!fs || !(await fs.stat(splitId(id).path).catch((): null => null))) {
					toaster.error('That file isn’t there any more.')
					return false
				}
				files.onopen(id, newTab, false)
				return true
			},
		})
	function goToNote(id: string) {
		const n = ws.notes.find((x) => x.id === id)
		if (!n) return
		const shown = ws.special === 'all' || (ws.special === 'bookmarks' && bookmarks.has(n.id)) || (ws.tag && n.tags.some((t) => t.toLowerCase() === ws.tag))
		if (!shown) ws.pickFolder(n.folder)
		ws.note = n.id
		void showNote()
	}

	const empty = $derived(started && !blocks && ws.roots.length === 0)
	/** The notes list's name, for the note's Back on a phone ("Back to Ideas"). */
	const listName = $derived(notesShape ? blockTree.listTitle() : ws.special === 'all' ? 'All Notes' : ws.special === 'bookmarks' ? 'Bookmarks' : (ws.tags.find((t) => t.id === ws.tag)?.label ?? folder?.name ?? 'Notes'))
	/** The sidebar's header buttons, in the kit's look beside its toggle: Search, then New Note. */
	/** The Window Controls Overlay is on: the title strip shows (src/lib/window-controls.ts sets `data-wco`). */
	let wco = $state(false)
	$effect(() => {
		const html = document.documentElement
		const read = () => (wco = html.hasAttribute('data-wco'))
		read()
		const watch = new MutationObserver(read)
		watch.observe(html, { attributes: true, attributeFilter: ['data-wco'] })
		return () => watch.disconnect()
	})
	const sideButtons = $derived<SidebarButton[]>(blocks ? [
		...(wco ? [] : [{ icon: 'lucide:search', label: 'Search', keys: 'Mod+P', testid: 'search', onclick: () => commands.run('page.open') } satisfies SidebarButton]),
		{ icon: 'lucide:square-pen', label: notesShape ? 'New Note' : 'New Page', keys: 'Mod+Alt+N', testid: 'sidebar-new-page', disabled: blockTree.status !== 'ready', onclick: () => commands.run('page.new') },
	] : [
		// The title strip's field searches instead, while it shows.
		...(wco ? [] : [{ icon: 'lucide:search', label: 'Search', keys: 'Mod+P', testid: 'search', onclick: () => commands.run('note.open') } satisfies SidebarButton]),
		{ icon: 'lucide:square-pen', label: 'New Note', keys: 'Mod+Alt+N', testid: 'sidebar-new-note', disabled: !newNoteFolder(), onclick: () => commands.run('note.new') },
	])
	const settingsTip = { text: 'Settings', keys: bindingKeys('Mod+,', mac) }
</script>

<svelte:window onkeydown={(e) => commands.handleKey(e)} />

<div class="contents" bind:this={root}>
	<!-- Installed with the Window Controls Overlay on: a title strip across the window holds the search field, the window's buttons on its ends (window-controls.css). -->
	<DesktopShell fill="window" stack bind:pushed bind:narrow titleBar={wco} titleBarOver="all" trafficLights={false} onsearch={wco ? () => commands.run('app.palette') : undefined} searchLabel="Search" searchKeys="Mod+K">
		{#snippet sidebar()}
			{#if phoneNotes}
				<PhoneHome copy={homeCopy} {captures} switcher={welcomeSwitcher} tools={homeTools} onopen={(key) => openPhoneNote(key, 'home')} onlist={openHomeList} oncapture={(kind) => capture(kind)} onfolder={() => void pickCaptureFolder()} onsearch={openSearch} />
			{:else if blocks}
				<Sidebar id="pw-sidebar" label="Parasol Writer" buttons={sideButtons} toggleAt="start" bind:mode={sidebarMode} footer={foot} minWidth={180} maxWidth={480}>
					{#if blockTree.status === 'ready'}<PageTree rail={sidebarMode !== 'open' && !narrow} onimport={commands.get('note.import') ? (id) => void blockTree.importNotes(id) : undefined} />{/if}
				</Sidebar>
			{:else if !empty}
				<Sidebar id="pw-sidebar" label="Parasol Writer" buttons={sideButtons} toggleAt="start" bind:mode={sidebarMode} footer={foot} minWidth={180} maxWidth={app.treeNotes ? 1000 : 360}>
					<FolderNav
						{ws}
						rail={sidebarMode !== 'open' && !narrow}
						bind:renaming
						onpick={pickFolder}
						ontag={pickTag}
						onspecial={pickSpecial}
						onnewfolder={(id) => void newFolder(id)}
						onrename={renameFolder}
						ondelete={trashFolder}
						onmove={moveFolder}
						ondropnote={moveNote}
						onclose={closeFolder}
						onunlock={(id) => void unlock(id)}
						onopenfolder={() => void addFolder()}
						onimport={(id) => void importNow(ws, id)}
						onexport={(id) => void exportFolder(id)}
						{treeFiles}
						openFile={files.open}
						onopennote={openFromTree}
						onopenfile={(a) => (files.show(a), void showNote())}
						{files}
						noteActions={{
							opennew: narrow ? undefined : (id) => openInNewTab(id),
							opennewfile: narrow ? undefined : (a) => files.show(a, true),
							rename: (id, t) => void renameFromList(id, t),
							duplicate: (id) => void duplicateNote(id),
							move: moveNote,
							trash: trashNote,
						}}
					/>
				</Sidebar>
			{/if}
		{/snippet}
		{#snippet overlay()}
			<Toaster {toaster} undoKey />
			{#if prompter}
				{#await import('@parasolui/ui/teleprompter') then { Teleprompter }}<Teleprompter open content={prompter.content} title={prompter.title} bind:settings={writingSetting.teleprompter} onclose={() => (prompter = null)} />{/await}
			{/if}
			<TrashConfirm bind:ask={trashAsk} />
			{#if shownVersion.now}{#await import('./panes/blocks/PageVersionDialog.svelte') then { default: PageVersionDialog }}<PageVersionDialog />{/await}{/if}
			<RecorderSheet />
			{#if phoneNotes}
				<FolderPicker bind:open={folderPick} />
				<PhoneSearch bind:open={searchOpen} within={searchWithin} hidden={noteShown && noteFrom === 'search'} onopen={(key) => openPhoneNote(key, 'search')} />
				<!-- Photo: the camera, straight away; the picture opens in a new note. -->
				<input bind:this={photoPick} type="file" accept="image/*" capture="environment" hidden data-testid="capture-photo-file" onchange={(e) => {
					const input = e.currentTarget
					const files = [...(input.files ?? [])]
					input.value = ''
					if (files.length) void newPhoneNote('photo', photoFor, files)
				}} />
			{/if}
			<CloseTemporary bind:ask={closeAsk} />
			<WorkspaceDialog bind:ask={workspaceAsk} suggest={() => workspaces.freeName('New Workspace')} oncreate={createWorkspace} onrename={(id, name) => workspaces.rename(id, name)} />
			<Dialog.Root bind:open={removeAsk}>
				<Dialog.Content placement="card" variant="confirm" showCloseButton={false} growCard={false} data-testid="workspace-remove-ask">
					<Dialog.Title>Remove “{workspaces.info.name}”?</Dialog.Title>
					{#if inVault()}
						<Dialog.Description>Its {blocks ? 'pages are' : 'notes are'} deleted from {workspaces.place()}. {sync.on ? (sync.status.waiting ? 'Some changes haven’t been uploaded to your account yet, and would be lost.' : 'They stay on your account.') : 'Download a backup first to keep them.'}</Dialog.Description>
					{:else}
						<Dialog.Description>It’s taken off the list of workspaces. Its notes stay where they are: folders on this device aren’t touched, and notes kept {workspaces.kept()} stay in its storage.</Dialog.Description>
					{/if}
					<Dialog.Footer>
						{#if inVault()}<Button variant="outline" onclick={() => void downloadBackup()} data-testid="workspace-remove-backup">Download Backup</Button>{/if}
						<Button variant="outline" onclick={() => (removeAsk = false)}>Cancel</Button>
						<Dialog.Action destructive onclick={() => void removeWorkspace()} data-testid="workspace-remove-go">Remove Workspace</Dialog.Action>
					</Dialog.Footer>
				</Dialog.Content>
			</Dialog.Root>
			<!-- Restore from Backup's file picker. -->
			<input bind:this={restorePick} type="file" accept=".parasol" hidden data-testid="workspace-restore-file" onchange={(e) => {
				const input = e.currentTarget
				void restoreFrom(input.files?.[0])
				input.value = ''
			}} />
			<!-- Paper Mode's desk, right-clicked outside the page. -->
			<ContextMenu.Root onOpenChange={(open) => !open && (deskMenuAt = null)}>
				<ContextMenu.Open at={deskMenuAt} />
				<ContextMenu.Content class="min-w-52" data-testid="desk-menu">
					{#if deskMenuFor}
						{@const s = deskMenuFor}
						{@const d = pageDesk.desk(s.id)}
						<ContextMenu.Item disabled={!d.image} onSelect={() => (blocks ? (pageDeskUi.edit = s.id) : (deskEditFor = s.id))} data-testid="desk-menu-reposition"><ParasolIcon name="lucide:move" />Reposition</ContextMenu.Item>
						<ContextMenu.Item onSelect={() => ((deskFor = s.id), (deskOpen = true))} data-testid="desk-menu-background"><ParasolIcon name="lucide:image" />Change Paper Background…</ContextMenu.Item>
						<ContextMenu.Separator />
						<ContextMenu.Item onSelect={() => setMode('paper', false, s)} data-testid="desk-menu-off"><ParasolIcon name="lucide:file-text" />Turn Off Paper Mode<ContextMenu.Shortcut keys={bindingKeys(MODE_KEYS.paper, mac)} /></ContextMenu.Item>
					{/if}
				</ContextMenu.Content>
			</ContextMenu.Root>
			<Dialog.Root bind:open={deskOpen}>
				<Dialog.Content look="surface" size="lg" growCard={false} class="flex h-[min(36rem,80vh)] flex-col gap-0 overflow-hidden p-0" data-testid="desk-dialog">
					<Dialog.Header class="sr-only"><Dialog.Title>Paper Background</Dialog.Title></Dialog.Header>
					{#if deskNote}{@const id = deskNote}{#await import('@parasolui/ui/paper') then { PaperBackgroundPicker }}<PaperBackgroundPicker
							desk={pageDesk.desk(id)}
							columns={3}
							onpick={(d) => {
								pageDesk.set(id, d)
								deskOpen = false
							}}
							data-testid="desk-picker" />{/await}
						{#if pageDesk.of(id)}
							<!-- A note with its own background can follow Settings' Default again. -->
							<div class="pw-desk-default">
								<Button variant="outline" size="sm" onclick={() => (pageDesk.set(id, null), (deskOpen = false))} data-testid="desk-default">Use Default</Button>
							</div>
						{/if}{/if}
				</Dialog.Content>
			</Dialog.Root>
			{#if blocks && formulaAsk.field}{@const field = formulaAsk.field}{#await import('./panes/blocks/DbFormula.svelte') then { default: DbFormula }}<DbFormula {field} close={() => (formulaAsk.field = null)} />{/await}{/if}
			{#if trashSeen}{#if blocks}{#await import('./panes/blocks/PageTrash.svelte') then { default: PageTrash }}<PageTrash bind:open={pageTrashOpen} />{/await}{:else}{#await import('./panes/TrashDialog.svelte') then { default: TrashDialog }}<TrashDialog bind:open={trashOpen} {ws} onrestore={restoreTrashed} onerror={(m) => toaster.error(m)} />{/await}{/if}{/if}
			{#if settingsSeen}{#await import('./Settings.svelte') then { default: Settings }}<Settings bind:open={settingsOpen} bind:page={settingsPage} {theme} look={narrow ? undefined : look} oncustomize={customizeLook} host={plugins} app={pluginApp} {ws} onexport={() => void (blocks ? (notesShape ? blockTree.exportNotes(blockTree.current) : blockTree.exportMarkdown(blockTree.currentPage)) : exportNote())} onexportall={() => void (blocks ? (notesShape ? blockTree.exportNotes(null) : blockTree.exportMarkdown(null)) : exportAllNotes())} onimport={commands.get('note.import') ? () => void commands.run('note.import') : undefined} onbackup={() => void downloadBackup()} onrestored={(id) => void switchWorkspace(id)} />{/await}{/if}
			{#if DEV}<MarkupMode app="Parasol Writer" />{/if}
			{#if timerOn}<FloatingTimer {timer} paper={paperOn} />{/if}
			{#if narrow}
				<!-- A phone: the side pane (Outline, Info, History) is a sheet over the note, not a pane beside it. -->
				<Drawer.Root bind:open={sideSheet}>
					<Drawer.Content growCard={false} class="pw-side-sheet" data-testid="side-sheet">
						<Drawer.Title class="sr-only">Side Pane</Drawer.Title>
						<SidePane host={plugins} app={pluginApp} {files} />
					</Drawer.Content>
				</Drawer.Root>
			{/if}
			{#if paletteSeen}{#await import('./lazy/command-palette') then { CommandPalette }}<CommandPalette actions={commands} hues={paletteHue} bind:open={paletteOpen} bind:at={paletteAt} placeholder="Search commands and notes" remember="parasol-writer:palette" {suggested} />{/await}{/if}
		{/snippet}
		<div class="relative flex min-h-0 min-w-0 flex-1">
			{#if startCopy}
				<!-- The note the visit starts on, from its kept copy, over where its own page is being drawn. A tap on its text is kept for that page. -->
				<div
					class="pw-start-note pw-phone-row"
					role="presentation"
					onpointerdowncapture={(e) => (tapDown = { x: e.clientX, y: e.clientY })}
					onpointerupcapture={(e) => {
						const moved = !tapDown || Math.hypot(e.clientX - tapDown.x, e.clientY - tapDown.y) > 10
						startTap = moved ? null : { x: e.clientX, y: e.clientY }
					}}
				>
					<StartNote note={startCopy} lead={backShown} />
				</div>
			{/if}
			{#if !started}
				<!-- Reading the folders: nothing, rather than the welcome screen for a moment. -->
			{:else if vaultError}
				<!-- A database workspace whose vault didn't open. -->
				<div class="pw-vault-error" data-testid="vault-error">
					{#if workspaces.list.length > 1}<div class="pw-vault-error-top">{@render welcomeSwitcher()}</div>{/if}
					<EmptyState icon="lucide:database" title={workspaces.info.name} description={vaultError} />
				</div>
			{:else if notesShape && narrow}
				<!-- A phone: the notes list, and the open note over it (the kit's MasterDetail, stacked), as a Markdown workspace's. No tabs or splits: the note in the tab in front. -->
				<!-- Under them, Folders or Tags when the list was opened from there (a second MasterDetail, which is a history entry only then). -->
				<MasterDetail bind:open={listOpen} history={false}>
					{#snippet list()}
						{#if browse && blockTree.status === 'ready'}
							<div class="pw-phone-screen" data-testid="phone-lists">
								<PhoneBrowse kind={browse} onback={goHome} onpick={(id) => (blockTree.go(id), (listOpen = true))} />
								{@render phoneBar(!listOpen)}
							</div>
						{/if}
					{/snippet}
					{#snippet detail()}
						<MasterDetail bind:open={noteShown}>
							{#snippet list()}
								{#if blockTree.status === 'ready' && listSeen}
									<div class="pw-phone-screen">
										<NotesListPane newTip={tip('page.new')} phone back={{ to: browse === 'folders' ? 'Folders' : browse === 'tags' ? 'Tags' : 'Home', go: listBack }} onpick={() => (showNote('list'), void keepTap(blockTree.current))} />
										{@render phoneBar(listOpen)}
									</div>
								{/if}
							{/snippet}
							{#snippet detail()}
								<main class="pw-phone-row flex min-h-0 min-w-0 flex-1 flex-col" data-testid="phone-note">
									{#if rowOf(blockTree.current)}
										{#key blockTree.current}
											<PageGroup id={blockTree.current!} group={blockTree.tabs.layout.activeId} active toggle={false} {tip} modes={pageModes} lead={phoneLead} onside={openSide} onadd={newPage} />
										{/key}
									{:else}
										<EmptyState icon="lucide:file-text" title="No note open" description="Pick a note in the list." />
									{/if}
								</main>
							{/snippet}
						</MasterDetail>
					{/snippet}
				</MasterDetail>
			{:else if blocks}
				{#if notesShape && blockTree.status === 'ready'}
					<DockPane side="start" id="pw-notes-list" bind:open={blockTree.listOpen.current} bind:size={() => blockTree.listSize, (v) => v !== undefined && (blockTree.listSize = v)} defaultSize={300} min={240} max={1600} room={320} label="Notes width">
						<NotesListPane newTip={tip('page.new')} />
					</DockPane>
				{/if}
				<main class="flex min-h-0 min-w-0 flex-1 flex-col">
					<!-- One page shows no tab bar; a second tab (⌘-click, Open in New Tab, ⌘T) or a split brings it. -->
					<DocGroups layout={blockTree.tabs.layout} item={pageTab} label="Open pages" hideSingle splitKey={false} canClose={blockTree.tabs.canClose} minWidth={320} onadd={() => blockTree.newTab()} addLabel="New Tab" testid="page-tabs">
						{#snippet children({ doc, group, active })}
							<PageGroup id={doc} group={group.id} {active} toggle={!pageTabBar} {tip} modes={pageModes} onside={!sideOpen && !pageTabBar ? () => (sideOpen = true) : undefined} onadd={newPage} />
						{/snippet}
						{#snippet empty()}
							{#if notesShape}
								<EmptyState icon="lucide:file-text" title="No note open" description="Pick a note in the list, or make a new one.">
									{#snippet actions()}<Button variant="outline" onclick={newPage} data-testid="empty-new-note">New Note</Button>{/snippet}
								</EmptyState>
							{:else}<BlockPage onadd={newPage} />{/if}
						{/snippet}
						{#snippet start()}<SidebarToggle />{/snippet}
						{#snippet end()}{#if !sideOpen}{@render sideToggle()}{/if}{/snippet}
					</DocGroups>
				</main>
				<DockPane side="end" id="pw-side-pane" bind:open={sideOpen} collapse slide={SIDE_SLIDES} defaultSize={260} min={200} max={420} room={320} label="Side pane width">
					<SidePane host={plugins} app={pluginApp} closeTip={tip('view.side')} onclose={() => (sideOpen = false)} />
				</DockPane>
			{:else if empty}
				<Welcome title={workspaces.current === FIRST ? undefined : workspaces.info.name} top={workspaces.list.length > 1 ? welcomeSwitcher : undefined} onkind={workspaces.list.length === 1 ? firstKind : undefined} onfolder={() => void addFolder()} onprivate={() => openPrivate(ws)} onsession={() => void openSession(ws).then(() => warnTemporary(ws))} />
			{:else if narrow}
				<!-- A phone: the notes list, and the open note over it (the kit's MasterDetail, stacked). No tabs or splits: one note at a time. -->
				<MasterDetail bind:open={noteShown}>
					{#snippet list()}{@render notesList()}{/snippet}
					{#snippet detail()}
						<main class="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="phone-note">
							{#if files.current}
								{@const a = files.current}
								{#snippet bar()}{@render fileBar(tabs.layout.activeId, a)}{/snippet}
								{#if asCode(a)}<CodeFileView {files} file={a} {bar} />{:else}<AttachmentView {files} file={a} {bar} />{/if}
							{:else if view}
								{@render pane(view)}
							{:else}
								<EmptyState icon="lucide:file-text" title="No note open" description="Pick a note in the list." />
							{/if}
							{#if statusShown}
								<WritingStatus words={words?.words ?? 0} selected={words?.selected ?? 0} bind:wpm={reading.current} timer={timerOn && timerSetting.current.statusBar ? timer : undefined} />
							{/if}
						</main>
					{/snippet}
				</MasterDetail>
			{:else}
				{#if !treeOnly}
					<DockPane side="start" id="pw-notes-pane" bind:open={notesOpen} defaultSize={280} min={220} max={900} room={320} label="Notes width">
						{@render notesList()}
					</DockPane>
				{/if}
				<main class="flex min-h-0 min-w-0 flex-1 flex-col">
					<!-- One note shows no tab bar; a second tab (⌘-click, Open in New Tab) or a split brings it. -->
					<DocGroups layout={tabs.layout} item={tabItem} label="Open notes" hideSingle splitKey={false} canClose={tabs.canClose} minWidth={320} testid="note-tabs">
						{#snippet children({ group })}
							{@const t = tabOf(group.tabs.doc)}
							{@const v = views.get(group.id)}
							{@const fileId = t?.kind === 'file' ? t.id : keptFile[group.id]}
							{#if fileId}
								{@const a = files.get(fileId)}
								{@const on = t?.kind === 'file'}
								{#snippet bar()}{@render fileBar(group.id, a)}{/snippet}
								<div class={on ? 'contents' : 'pw-kept-file'} inert={!on} aria-hidden={!on || undefined}>{#if asCode(a)}<CodeFileView {files} file={a} {bar} />{:else}<AttachmentView {files} file={a} {bar} />{/if}</div>
							{/if}
							{#if t?.kind !== 'file' && v}{@render pane(v)}{/if}
						{/snippet}
						{#snippet empty()}
							{@const v = views.get(tabs.layout.group.id)}
							{#if v}{@render pane(v)}{/if}
						{/snippet}
						<!-- With the tab bar shown, the notes list's button leads it and the side pane's (while it's shut) ends it. -->
						{#snippet start()}{@render notesToggle()}{/snippet}
						{#snippet end()}{#if !sideOpen}{@render sideToggle()}{/if}{/snippet}
					</DocGroups>
					{#if statusShown}
						<WritingStatus words={words?.words ?? 0} selected={words?.selected ?? 0} bind:wpm={reading.current} timer={timerOn && timerSetting.current.statusBar ? timer : undefined} />
					{/if}
				</main>
				<DockPane side="end" id="pw-side-pane" bind:open={sideOpen} collapse slide={SIDE_SLIDES} defaultSize={260} min={200} max={420} room={320} label="Side pane width">
					<SidePane host={plugins} app={pluginApp} {files} closeTip={tip('view.side')} onclose={() => (sideOpen = false)} />
				</DockPane>
			{/if}
		</div>
	</DesktopShell>
</div>

{#snippet notesList()}
	<NotesPane
		{ws}
		{files}
		{tags}
		bind:list={noteList}
		newTip={tip('note.new')}
		cannew={!!newNoteFolder()}
		onnew={() => void newNote()}
		onopen={openNote}
		onopennew={narrow ? undefined : openInNewTab}
		autoselect={!narrow && !closedAll && !tabs.has}
		ondelete={trashNote}
		onmove={moveNote}
		onduplicate={(id) => void duplicateNote(id)}
		onrename={(id, t) => void renameFromList(id, t)}
		phone={narrow}
		onpick={() => void showNote()}
	/>
{/snippet}

{#snippet backShown()}
	<!-- Back as the start note's copy shows it (StartNote): the same button, before there is a screen to go back to. A visit that starts on a note goes back to Home. -->
	<PhoneBack to="Home" inert bare />
{/snippet}

{#snippet back()}
	<!-- A phone: the note's (or file's) Back, to its list, where the notes list's button goes. A Notes workspace's names where it goes. -->
	{#if phoneNotes}
		<PhoneBack to={noteFrom === 'home' ? 'Home' : noteFrom === 'search' ? 'Search' : listName} onclick={hideNote} testid="note-back" bare />
	{:else}
	<Button variant="ghost" size="icon-sm" aria-label="Back to {listName}" onclick={hideNote} data-testid="note-back" {@attach shellTooltip(`Back to ${listName}`)}>
		<ParasolIcon name="lucide:chevron-left" class="size-5" />
	</Button>
	{/if}
{/snippet}

{#snippet phoneLead()}
	<!-- What leads a phone's note: Back, and the title, which shows its path. -->
	{@render back()}
	{@const at = rowOf(blockTree.current)}
	{#if at}<PhoneTitle path={[...blockTree.path(at.db).map((n) => ({ id: n.id, label: n.title || 'Untitled' })), { id: blockTree.current!, label: blockTree.title(blockTree.current!) || 'Untitled' }]} onhome={goHome} onfolder={showFolder} />{/if}
{/snippet}

{#snippet phoneBar(front: boolean)}
	<!-- Under a phone's lists: Home, Search, and New (a note or a voice note, filed where the list is). -->
	<PhoneBar front={front && pushed && !noteShown && !searchOpen} voice={recorder.available} onhome={goHome} onsearch={openSearch} onnote={() => void newPhoneNote('note', listPlace())} onvoice={() => capture('voice', listPlace())} />
{/snippet}

{#snippet homeTools()}
	<!-- Home's gear: what a wide window keeps at the foot of its sidebar. In the phone app it is iOS's own card (gearMenu). -->
	<DropdownMenu.Root bind:open={gearMenu.open}>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="icon-sm" aria-label="Settings and more" data-testid="home-gear" {@attach shellTooltip('Settings and more')}><ParasolIcon name="lucide:settings" class="size-5" /></Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="min-w-48" data-testid="home-gear-menu">
			<DropdownMenu.Item onSelect={() => (pageTrashOpen = true)} data-testid="home-trash"><ParasolIcon name="lucide:trash" />Trash</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => setTimeout(() => (themeOpen = true), 150)} data-testid="home-theme"><ParasolIcon name="lucide:palette" />Theme</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => commands.run('app.settings')} data-testid="home-settings"><ParasolIcon name="lucide:settings" />Settings</DropdownMenu.Item>
			{#if sync.on}
				{@const now = syncText(sync.status)}
				<DropdownMenu.Item onSelect={() => openSettings('account')} data-testid="home-sync"><ParasolIcon name={now.icon} />Sync: {now.title}</DropdownMenu.Item>
			{/if}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
	<!-- The theme picker opens from the menu's Theme, under the gear. -->
	<ThemeMenu {theme} bind:open={themeOpen} side="bottom" align="end">
		{#snippet trigger(props)}<span {...props} class="pw-home-anchor" role="presentation" tabindex="-1"></span>{/snippet}
	</ThemeMenu>
{/snippet}

{#snippet notesToggle()}
	<!-- A list, not the sidebar's icon: with both shut, the two buttons are side by side. -->
	<!-- No notes list while the folder tree holds the folder's notes, so no button for it. -->
	{#if !treeOnly}<Button variant="ghost" size="icon-sm" aria-label={commands.labelOf('view.notes')} onclick={() => commands.run('view.notes')} data-testid="notes-toggle" {@attach shellTooltip(tip('view.notes'))}>
		<ParasolIcon name="lucide:list" class="size-4" />
	</Button>{/if}
{/snippet}


{#snippet sideToggle()}
	<Button variant="ghost" size="icon-sm" aria-label={commands.labelOf('view.side')} onclick={() => commands.run('view.side')} data-testid="side-toggle" {@attach shellTooltip(tip('view.side'))}>
		<ParasolIcon name="lucide:panel-right" class="size-4" />
	</Button>
{/snippet}

{#snippet sideButton()}
	<!-- A phone: the side pane opens as a sheet. -->
	<Button variant="ghost" size="icon-sm" aria-label="Show Side Pane" onclick={openSide} data-testid="side-sheet-open" {@attach shellTooltip(tip('view.side'))}>
		<ParasolIcon name="lucide:panel-right" class="size-4" />
	</Button>
{/snippet}

{#snippet pane(v: NoteView)}
	{@const vn = noteOf(v.shown)}
	{@const plain = !!v.shown && plainText.current}
	{#snippet bar()}{@render pageBar(v, vn)}{/snippet}
	<!-- While the next note loads, the one before stays drawn but takes no typing: an edit would go to the wrong note. -->
	{@const compareHere = !!comparing && v.group === comparing.group && v.shown?.id === comparing.id}
	{#if compareHere && comparing && v.shown}
		<CompareView history={history} id={comparing.id} text={v.shown.text} bind:name={() => comparing?.name ?? '', (n) => comparing && (comparing.name = n)} bind:mode={() => comparing?.mode ?? 'diff', (m) => comparing && (comparing.mode = m)} bind:old={() => comparing?.old ?? null, (t) => comparing && (comparing.old = t)} onrestore={(n) => void restoreVersion(n)} onclose={() => (comparing = null)} />
	{/if}
	<div class={compareHere && comparing?.mode === 'diff' ? 'hidden' : 'contents'} inert={v.shown !== v.session}>
	<NotePage
		session={v.shown}
		title={vn?.title ?? ''}
		{bar}
		section={v.section}
		onsection={(p) => (v.section = p)}
		onready={(e) => {
			v.editor = e
			if (e) warmUp()
		}}
		menuItems={textItems}
		onrename={(t) => void renameNote(v.shown, t)}
		ontrashfile={trashFile}
		onwords={(c) => (v.words = c)}
		extensions={v.extensions}
		shared={views.shared(v)}
		{plain}
		paper={!!v.shown && writingModes.on(v.shown.id, 'paper')}
		ondeskmenu={(at) => v.shown && ((deskMenuFor = v.shown), (deskMenuAt = { at }))}
		bind:deskRepositioning={() => !!v.shown && deskEditFor === v.shown.id, (on) => (deskEditFor = on && v.shown ? v.shown.id : null)}
		focus={writingModes.focus}
		tabBar={(page) => page.closest('.parasol-dgroup')?.querySelector<HTMLElement>(':scope > .parasol-dgroup-bar')}
		links={linksFrom}
		hemingway={!!v.shown && writingModes.on(v.shown.id, 'hemingway') && !plain}
		focusTitle={!!v.shown && v.shown === v.session && v.shown.id === freshNote}
		version={compareHere && comparing?.mode === 'old' ? comparing.old : null}
		ontitlefocused={() => (freshNote = null)}
	/>
	</div>
{/snippet}

{#snippet fileBar(group: string, a: Attachment | null)}
	{#if narrow}{@render back()}{:else if !tabBar && group === corners.first}{@render notesToggle()}{/if}
	<div class="pw-bar-place">
		{#if narrow && a}<PhoneTitle path={fileCrumbs(a)} onhome={goHome} onfolder={showFolder} />{:else}<Breadcrumbs items={fileCrumbs(a)} label="Where this file is" testid="crumbs" onnavigate={(id) => openCrumb(id)} onrename={a && writable(a.id) ? (name) => renameFromBar(a.id, name) : undefined} />{/if}
	</div>
	{#if narrow}
		{@render sideButton()}
	{:else if !tabBar && !sideOpen && group === corners.last}
		{@render sideToggle()}
	{/if}
{/snippet}

<!-- The writing modes in a Block Tree page's ⋯ menu, as a note's. -->
{#snippet pageModes(id: string)}
	{@const paperHere = writingModes.on(id, 'paper')}
	<DropdownMenu.Separator />
	{#if !narrow}<DropdownMenu.CheckboxItem bind:checked={() => writingModes.focus, (on) => setMode('focus', on)} data-testid="writing-focus">
		<ParasolIcon name="lucide:focus" />Focus Mode
	</DropdownMenu.CheckboxItem>{/if}
	<DropdownMenu.CheckboxItem bind:checked={() => writingModes.on(id, 'hemingway'), (on) => setMode('hemingway', on, { id })} data-testid="writing-hemingway">
		<ParasolIcon name="lucide:feather" />Hemingway Mode
	</DropdownMenu.CheckboxItem>
	<DropdownMenu.CheckboxItem bind:checked={() => paperHere, (on) => setMode('paper', on, { id })} data-testid="writing-paper">
		<ParasolIcon name="lucide:file-text" />Paper Mode
	</DropdownMenu.CheckboxItem>
	{#if paperHere}
		<DropdownMenu.Sub>
			<DropdownMenu.SubTrigger data-testid="paper-options"><ParasolIcon name="lucide:sliders-horizontal" />Paper Mode Options</DropdownMenu.SubTrigger>
			<DropdownMenu.SubContent class="min-w-60">
				<PaperMenu page={id} onmore={() => ((deskFor = id), (deskOpen = true))} />
			</DropdownMenu.SubContent>
		</DropdownMenu.Sub>
	{/if}
	<!-- Not on a phone: the app already has the whole screen there. -->
	{#if fullScreen.can && !narrow}
		<DropdownMenu.Item onSelect={() => void fullScreen.toggle()} data-testid="full-screen">
			<ParasolIcon name={fullScreen.on ? 'lucide:minimize' : 'lucide:maximize'} />{fullScreen.on ? 'Exit Full Screen' : 'Enter Full Screen'}<DropdownMenu.Shortcut keys={bindingKeys(MODE_KEYS.fullScreen, mac)} />
		</DropdownMenu.Item>
	{/if}
{/snippet}

{#snippet pageBar(v: NoteView, vn: Note | null)}
	<!-- With no tab bar, the notes list's button leads the page's bar and the side pane's ends it (with tabs, they're in the tab bar). -->
	{#if narrow}{@render back()}{:else if !tabBar && v.group === corners.first}{@render notesToggle()}{/if}
	<div class="pw-bar-place">
		<!-- A phone: only the note's title, which shows its path. -->
		{#if narrow && vn}<PhoneTitle path={crumbsOf(vn)} onhome={goHome} onfolder={showFolder} />{:else}<Breadcrumbs items={crumbsOf(vn)} label="Where this note is" testid="crumbs" onnavigate={(id) => openCrumb(id)} onrename={vn && v.shown && writable(vn.id) ? (name) => renameNote(v.shown, name) : undefined} />{/if}
	</div>
	{#if v.shown}
		{@const session = v.shown}
		{@const paperHere = writingModes.on(session.id, 'paper')}
		{@const hemingwayHere = writingModes.on(session.id, 'hemingway')}
		{@const plainHere = plainText.current}
		<span class="pw-save" data-state={session.state} data-testid="save-state">
			{#if session.state === 'unsaved'}Edited{:else if session.state === 'saving'}Saving…{:else if session.state === 'error'}Couldn’t save{/if}
		</span>
		{#if session.state === 'error'}
			<Button variant="ghost" size="sm" onclick={() => session.retry()}>Try Again</Button>
		{/if}
		{@const marked = bookmarks.has(session.id)}
		<!-- A phone: Bookmark is in the ⋯ menu, and there is no Focus Mode. -->
		{#if !narrow}
		<Button variant="ghost" size="icon-sm" class="pw-bookmark" aria-label={marked ? 'Remove Bookmark' : 'Bookmark'} aria-pressed={marked} onclick={() => bookmarks.toggle(session.id)} data-testid="bookmark" {@attach shellTooltip(marked ? 'Remove Bookmark' : 'Bookmark')}>
			{#if marked}
				<ParasolIcon name="lucide:bookmark-check" class="pw-bookmark-on size-4" />
				<ParasolIcon name="lucide:bookmark-x" class="pw-bookmark-off size-4" />
			{:else}
				<ParasolIcon name="lucide:bookmark" class="size-4" />
			{/if}
		</Button>
		<!-- Focus Mode's button and its way out share a place, so the bar doesn't shift. -->
		{#if writingModes.focus}
			<FocusExitButton shortcut={MODE_KEYS.focus} />
		{:else}
			<Button variant="ghost" size="icon-sm" aria-label="Focus Mode" onclick={() => commands.run('mode.focus')} data-testid="focus-button" {@attach shellTooltip(tip('mode.focus'))}>
				<ParasolIcon name="lucide:focus" class="size-4" />
			</Button>
		{/if}
		{/if}
		<DropdownMenu.Root bind:open={() => noteMenuFor === v.group, (on) => (on && narrow && isNativeApp() ? (noteMenu.open = true) : (noteMenuFor = on ? v.group : null))}>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="icon-sm" aria-label="Note menu" data-testid="note-menu-button" {@attach shellTooltip('Note menu')}>
						<ParasolIcon name="lucide:ellipsis" class="size-4" />
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="min-w-60">
				{#if narrow}
					<DropdownMenu.Item onSelect={() => bookmarks.toggle(session.id)} data-testid="note-bookmark"><ParasolIcon name={marked ? 'lucide:bookmark-x' : 'lucide:bookmark'} />{marked ? 'Remove Bookmark' : 'Bookmark'}</DropdownMenu.Item>
					<DropdownMenu.Separator />
				{/if}
				<!-- Text, then the writing modes (Paper's options under it while it's on), the Teleprompter, then the file. -->
				<TextMenu id={session.id} appWidth />
				<DropdownMenu.Separator />
				<!-- A row that shows a check carries no shortcut (the check and the keys would share the row's end); the keys still work and show in the command palette. -->
				<DropdownMenu.CheckboxItem bind:checked={() => hemingwayHere && !plainHere, (on) => setMode('hemingway', on, session)} disabled={plainHere} data-testid="writing-hemingway">
					<ParasolIcon name="lucide:feather" />Hemingway Mode
				</DropdownMenu.CheckboxItem>
				<DropdownMenu.CheckboxItem bind:checked={() => paperHere, (on) => setMode('paper', on, session)} data-testid="writing-paper">
					<ParasolIcon name="lucide:file-text" />Paper Mode
				</DropdownMenu.CheckboxItem>
				{#if paperHere}
					<DropdownMenu.Sub>
						<DropdownMenu.SubTrigger data-testid="paper-options"><ParasolIcon name="lucide:sliders-horizontal" />Paper Mode Options</DropdownMenu.SubTrigger>
						<DropdownMenu.SubContent class="min-w-60">
							<PaperMenu page={session.id} onmore={() => (deskOpen = true)} />
						</DropdownMenu.SubContent>
					</DropdownMenu.Sub>
				{/if}
				<DropdownMenu.CheckboxItem bind:checked={() => plainHere, (on) => setPlain(on)} data-testid="mode-plain">
					<ParasolIcon name="lucide:code" />Plain Text Mode
				</DropdownMenu.CheckboxItem>
				<!-- Not on a phone: the app already has the whole screen there. -->
				{#if fullScreen.can && !narrow}
					<DropdownMenu.Item onSelect={() => void fullScreen.toggle()} data-testid="full-screen">
						<ParasolIcon name={fullScreen.on ? 'lucide:minimize' : 'lucide:maximize'} />{fullScreen.on ? 'Exit Full Screen' : 'Enter Full Screen'}<DropdownMenu.Shortcut keys={bindingKeys(MODE_KEYS.fullScreen, mac)} />
					</DropdownMenu.Item>
				{/if}
				<DropdownMenu.Separator />
				<DropdownMenu.Item onSelect={() => openPrompter()} data-testid="writing-teleprompter">
					<ParasolIcon name="lucide:presentation" />Teleprompter<DropdownMenu.Shortcut keys={bindingKeys(MODE_KEYS.teleprompter, mac)} />
				</DropdownMenu.Item>
				<DropdownMenu.Separator />
				<TimerMenu />
				<DropdownMenu.Item onSelect={() => void exportNote()} data-testid="note-export"><ParasolIcon name="lucide:download" />Export Note</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={() => void printNote()} data-testid="note-print"><ParasolIcon name="lucide:printer" />Print…</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={() => commands.run('note.move')}><ParasolIcon name="lucide:folder-input" />Move to…</DropdownMenu.Item>
				<DropdownMenu.Item onSelect={() => commands.run('note.delete')}><ParasolIcon name="lucide:trash-2" />Move to Trash</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{/if}
	{#if narrow}
		{@render sideButton()}
	{:else if !tabBar && !sideOpen && v.group === corners.last}
		{@render sideToggle()}
	{/if}
{/snippet}

{#snippet switcher()}
	<WorkspaceSwitcher spaces={workspaces} onswitch={(id) => void switchWorkspace(id)} onnew={() => (workspaceAsk = { mode: 'new' })} onrename={() => commands.run('workspace.rename')} onremove={() => (removeAsk = true)} onbackup={inVault() ? () => void downloadBackup() : undefined} onrestore={() => restorePick?.click()}>
		{#snippet end()}
			{#if sync.on}
				{@const now = syncText(sync.status)}
				<Button variant="ghost" size="icon-sm" class={needsYou(sync.status) ? 'text-destructive' : 'text-muted-foreground'} aria-label="Sync: {now.title}" onclick={() => openSettings('account')} data-testid="sync-icon" {@attach shellTooltip({ text: now.title })}><ParasolIcon name={now.icon} /></Button>
			{/if}
			<Button variant="ghost" size="icon-sm" aria-label="Settings" onclick={() => openSettings()} data-testid="settings" {@attach shellTooltip(settingsTip)}><ParasolIcon name="lucide:settings" /></Button>
		{/snippet}
	</WorkspaceSwitcher>
{/snippet}
{#snippet welcomeSwitcher()}
	<WorkspaceSwitcher spaces={workspaces} compact onswitch={(id) => void switchWorkspace(id)} onnew={() => (workspaceAsk = { mode: 'new' })} onrename={() => commands.run('workspace.rename')} onremove={() => (removeAsk = true)} onbackup={inVault() ? () => void downloadBackup() : undefined} onrestore={() => restorePick?.click()} />
{/snippet}
{#snippet foot()}
	<SidebarSection>
		{#if offline.installable}
			<SidebarItem icon="lucide:download" label="Install App" push={false} onclick={() => void offline.install()} data-testid="install" />
		{/if}
		<SidebarItem icon="lucide:trash" label="Trash" push={false} onclick={() => (blocks ? (pageTrashOpen = true) : (trashOpen = true))} data-testid="trash" />
		<ThemeMenu {theme} {look} bind:open={themeOpen} bind:page={themePage} side="right" align="end">
			{#snippet trigger(props)}<SidebarItem {...props} icon="lucide:palette" label="Theme" push={false} />{/snippet}
		</ThemeMenu>
		<SidebarItem icon="lucide:github" label="GitHub" push={false} href={REPO} target="_blank" rel="noopener" data-testid="github">
			{#snippet trailing()}<ParasolIcon name="lucide:external-link" class="size-3.5 text-muted-foreground" />{/snippet}
		</SidebarItem>
		{#if DEV}
			<!-- Dev builds only: the Dev group's commands, as a flyout. -->
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}<SidebarItem {...props} icon="lucide:wrench" label="Dev" push={false} data-testid="dev-menu" />{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content side="right" align="end" class="min-w-52" data-testid="dev-menu-items">
					{#each commands.list().filter((a) => a.group === 'Dev') as a (a.id)}
						<DropdownMenu.Item disabled={!commands.isEnabled(a)} onSelect={() => commands.run(a.id)} data-testid={a.id}><ParasolIcon name={a.icon ?? 'lucide:wrench'} />{commands.labelOf(a.id)}</DropdownMenu.Item>
					{/each}
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		{/if}
	</SidebarSection>
	<!-- The workspace switcher, at the very bottom (a divider above it in the Flush layout). -->
	{@render switcher()}
{/snippet}

<style>
	/* A phone's toasts sit above what is at the bottom of its screen: Home's dock, a list's bar. */
	:global(:root[data-phone-screen='home'] .parasol-toaster[data-parasol-toaster='bottom']) {
		bottom: calc(env(safe-area-inset-bottom, 0px) + var(--parasol-space-16) * 2 + var(--parasol-space-6));
	}
	:global(:root[data-phone-screen='list'] .parasol-toaster[data-parasol-toaster='bottom']) {
		bottom: calc(env(safe-area-inset-bottom, 0px) + var(--parasol-space-16) + var(--parasol-space-2));
	}
	/* A phone's screens sit side by side in boxes that hide the ones off to the side. Clipped, not
	   hidden: a hidden box still scrolls when something in a screen off to the side asks to be seen
	   (a list bringing its open row into view), and the screen in front slides away with it. */
	:global(.parasol-desktop-shell[data-stack]),
	:global(.parasol-desktop-shell[data-stack] .parasol-stack) {
		overflow: clip;
	}
	/* A phone's list screen: the list, to the bottom of the screen, and the bar floating over its end (PhoneBar). */
	.pw-phone-screen {
		position: relative;
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		background: var(--background);
	}
	/* Where the theme picker hangs from, under Home's gear: no size of its own. */
	:global(.pw-home-anchor) {
		width: 0;
		height: var(--parasol-space-8);
		pointer-events: none;
	}

	/* The start note's copy covers the place its own page is drawn in, until that page is in: over
	   all of that page, whose bar and icon are raised (to 6) within the same place. */
	.pw-start-note {
		position: absolute;
		inset: 0;
		z-index: 10;
		display: flex;
		flex-direction: column;
		min-height: 0;
		background: var(--background);
	}

	/* A database workspace whose vault didn't open. */
	.pw-vault-error {
		position: relative;
		display: grid;
		flex: 1;
		place-items: center;
	}
	.pw-vault-error-top {
		position: absolute;
		inset-block-start: var(--parasol-space-3);
		inset-inline-start: var(--parasol-space-3);
	}
	/* A phone's note in a Notes workspace: its one Back goes to the list (the bar's lead), so the views inside it don't add the shell's Back to home. */
	.pw-phone-row :global(.parasol-sidebar-show) {
		display: none;
	}
	/* The side pane's sheet: the pane fills the card, and its tabs are a finger's size, round, and clear of the card's round corners. */
	:global(.pw-side-sheet) {
		display: flex;
		flex-direction: column;
	}
	:global(.pw-side-sheet .pw-pane-bar) {
		padding: var(--parasol-space-2) var(--parasol-space-4);
	}
	:global(.pw-side-sheet [data-testid='side-tabs'] [role='tab']) {
		min-width: var(--parasol-touch-target);
		min-height: var(--parasol-touch-target);
		border-radius: var(--parasol-radius-full);
	}
	/* A group's last attachment while a note shows there (keptFile): laid out at the group's size, unseen. */
	:global(.parasol-dgroup-body):has(> .pw-kept-file) {
		position: relative;
	}
	.pw-kept-file {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		visibility: hidden;
		pointer-events: none;
	}
	.pw-desk-default {
		display: flex;
		justify-content: flex-end;
		padding: var(--parasol-space-2) var(--parasol-space-3);
		border-top: 1px solid var(--border-subtle);
	}
	.pw-bar-place {
		display: flex;
		flex: 1;
		min-width: 0;
		align-items: center;
	}
	/* A bookmarked note's bookmark is ticked; pointed at, it shows it would come off. */
	:global(.pw-bookmark .pw-bookmark-off),
	:global(.pw-bookmark:hover .pw-bookmark-on) {
		display: none;
	}
	:global(.pw-bookmark:hover .pw-bookmark-off) {
		display: block;
	}
	.pw-save {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--parasol-type-caption);
		color: var(--muted-foreground);
	}
	.pw-save[data-state='error'] {
		color: var(--destructive);
	}
</style>
