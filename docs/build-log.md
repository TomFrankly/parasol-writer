# Parasol Writer build log

How Parasol Writer was built on Parasol UI, one step at a time: what each step touched, which kit
docs it leaned on, and every snag. Snags are tagged:

- **docs gap**: the docs didn't say something a builder needed, or said it wrong.
- **kit bug**: the kit's code did the wrong thing (worked around here, or patched in `parasol/`).
- **setup problem**: tooling, install or configuration got in the way.

The kit copy came from the `claude/docs-editor-polish` branch, commit `96ca046d` (the full id is in
`parasol/kit-commit.txt`).

## Milestone 1: repo, kit copy and app shell

### Step 1.1: copy the starter and the packages

Docs used: `docs/start/quick-start.md` ("Make your app"), `apps/starter/*`.

Files: everything at the top of the repo (from `apps/starter`), `parasol/{tokens,ui,sources,uploads,checks,editor,tree,views}`, `parasol/kit-commit.txt`, `package.json`, `src/theme-options.ts`, `index.html`, `vite.config.ts`, `src/App.svelte`.

1. `cp -R apps/starter/. .`, then the packages into `parasol/`, then `rm -rf parasol/*/node_modules`.
2. Changed the four things the Quick start lists: `name`, `APP_KEY` (`parasol-writer`), the
   `<title>` and the sidebar's title, and the port (5410: 5345 is the starter's).
3. Added `@parasolui/editor`, `@parasolui/tree` and `@parasolui/views` to `dependencies`.
4. `npm install`, then `npm run check` (0 errors over 1,037 files), `npm run check:design` (0) and
   `npm run build`: all passed first time. The copy model works as written.

Snags:

- **docs gap**: the Quick start's table says an app with rich text copies "also editor and tree",
  but a rich-text *page* (the Notes demo's `PageShell`, `PageOutline`, `HeadingPathBar`,
  `PageProperties`) comes from `@parasolui/views`. Writer had to copy views too, though it has no
  data views. The table should say "Rich text pages (PageShell, outline): also views, editor and tree",
  or `PageShell` should move to the editor package.
- **docs gap**: `parasol/kit-commit.txt` holds a 64-character id (the kit repo uses SHA-256 object
  ids). The Quick start's `git rev-parse HEAD` is right, but a reader expecting a 40-character SHA
  may think it's wrong; one line saying so would help.
- **setup problem**: the starter has no test runner. Writer added `vitest` and `@playwright/test`
  (the kit's own versions, so the browsers already on the machine are reused). The Quick start
  could say which versions the kit uses.

### Step 1.2: public-repo files

Files: `LICENSE` (MIT), `.gitignore`, `.env.example`, `README.md`, `SECURITY.md`, `CONTRIBUTING.md`,
`.claude/launch.json` (`parasol-writer`, port 5410, `autoPort: false`), and the Dev Hub entry
(`parasol-writer`, port 5410, outside the repo).

Snags:

- **setup problem**: the starter's own `.gitignore` is two lines (`node_modules`, `dist`). Fine for a
  private app, not for a public one: Writer's covers env files, keys, `.wrangler/`, logs, editor and
  OS files. The starter could ship the fuller one, since every app copies it.

## Milestone 2: workspace and files

### Step 2.1: Markdown that round-trips

Docs used: `parasol/editor/src/markdown/*` (fromMarkdown, writeMarkdown), `docs/editor/markdown.md`.

Files: `src/lib/markdown/{schema.ts,note-file.ts,note-file.test.ts}`, `src/lib/markdown/fixtures/*.md`
(Obsidian, a GitHub README, Jekyll, Hugo with TOML, a Bear export, iA Writer, mixed plain Markdown,
and the kit's own block test).

The kit's writer normalizes Markdown (`__bold__` → `**bold**`, `*` bullets → `-`, setext headings →
`#`), so writing a whole note back after one edit would rewrite lines the person never touched.
`note-file.ts` keeps each run of unedited blocks as the exact text it was read from, and writes only
the blocks that changed through the kit's writer. Front matter (YAML `---` or TOML `+++`), the BOM,
CRLF line ends, blank-line runs and a missing final newline are all kept. 18 tests cover saving with
no edit (byte for byte, every fixture), one edited block, a deleted block and an added one.

Snags:

- **kit bug**: the reader turns some common Markdown into something else, and the writer then writes
  that back: raw HTML blocks (`<div>`, `<details>`) become paragraphs whose `<` is escaped, `[[Wiki
  links]]` and reference-style links (`[docs][ref]`) are escaped, `$$` math blocks collapse into one
  paragraph, and Obsidian callouts (`> [!note]`) read as plain quotes. Writer keeps them as they were
  while they're not edited; once edited, the kit's form is written. Fix in the kit:
  `parasol/editor/src/markdown/read.ts` should keep an HTML block as a raw block node (as `htmlComments`
  does for comments), and `write.ts` shouldn't escape `[[` or `[x][ref]` when the reference is defined.
- **docs gap**: no doc says the writer normalizes. An app that saves to files (not JSON) needs to know
  before it starts; a "Saving as Markdown files" section in `docs/editor/markdown.md` should point at
  `writeMarkdownCached` and say what changes.

### Step 2.2: the file system, the workspace, and file actions

Docs used: the Notes demo (`apps/site/src/demos/notes/App.svelte`, `store.svelte.ts`),
`parasol/ui/src/desktop/sidebar-tree.ts`, `SidebarItem.svelte`, `ListPane.svelte`.

Files: `src/lib/fs/{types.ts,handle-fs.ts,handles-db.ts,names.ts,memory-fs.ts,dom.d.ts}`,
`src/lib/workspace/{workspace.svelte.ts,roots.ts,tags.ts}` and their tests,
`src/panes/{FolderNav.svelte,NotesPane.svelte,drag.ts}`, `src/Welcome.svelte`, `src/App.svelte`,
`src/lib/dates.ts`, `e2e/workspace.spec.ts`, `vitest.config.ts`.

- One `RootFS` over a directory handle serves both a picked folder (File System Access) and the
  browser's private storage (OPFS); e2e tests run on OPFS. Picked folders' handles are kept in
  IndexedDB, and a folder the browser hasn't let us write after a reload shows a lock until clicked.
- Saves use `createWritable()`, which writes a swap file and swaps it in on close.
- File names are made safe for macOS, Windows and Linux (`names.ts`), and a taken name gets a number
  ("Untitled 2"), case-insensitively.
- Moving to the trash moves the file to `.parasol/trash/<time>/<path>` in its own root; trash older
  than 30 days is emptied on start. `.parasol` and other dot-folders are hidden from the tree.
- Every file action returns a step (create, mkdir, move, trash) that can be undone and redone, each
  checking the disk is as the step left it first (`undoStep`/`redoStep`). The toast's Undo uses it now;
  the edit history (Milestone 5) will keep them.
- Tags come from front matter `tags:` and inline `#tags` outside code.
- Folders drag into each other with the kit's `sidebarTree`; notes drag from the list onto folders
  with the browser's drag and drop. The left pane's rows are taller and their icons sit on a tile
  drawn round them, so the tree lines up with the notes list's rows.

Snags:

- **docs gap**: `sidebarTree`'s before/after zones assume rows have an order the app keeps. Folders
  on disk have none (they sort by name), so Writer treats before/after as "beside it" (into the same
  parent). The doc could say how to use it for name-sorted trees, or the attachment could take
  `zones: ['inside']`.
- **docs gap**: InlineEdit puts `data-testid` on its text field, not on a wrapper; tests that look for
  a field inside the test id find nothing. One line in the component's header would save the hunt.
- **setup problem**: the starter's `vitest` setup (Writer's own) needs `@sveltejs/vite-plugin-svelte`
  in `vitest.config.ts` to test a `.svelte.ts` store; the kit's tests do this, but the starter has none
  to copy from.
- **kit bug**: parasol-check's `sidebar-icon-column` rightly stops moving a sidebar icon, but
  SidebarSection has no actions slot, so an "Open Folder" button on a section's heading has to be
  placed over it with absolute positioning (as the Notes demo does: its own `workaround:` comment).
  Fix: give `SidebarSection` an `actions` snippet (`parasol/ui/src/desktop/SidebarSection.svelte`).

## Milestone 3: editor and saving

### Step 3.1: the page, autosave and outside changes

Docs used: the Notes demo's `NotePage.svelte`, `parasol/editor/src/ui/PageEditor.svelte`'s props
(`initialDoc`, `output: 'node'`, `htmlComments`, `footnotes`, `find`, `extensions`),
`parasol/editor/src/source` (MarkdownSource), `parasol/views/src/page/PageShell.svelte`.

Files: `src/NotePage.svelte`, `src/lib/editor/note-session.svelte.ts`, `src/App.svelte`,
`e2e/editor.spec.ts`.

- `NoteSession` holds one open note: the file as read, the page, and its save state (saved, edited,
  saving, conflict, error). The page hands over its document (`output: 'node'`), the note's
  Markdown is written with the round-trip layer, and the file is written only when the Markdown
  changed. Saves come a moment after typing stops, when the window loses focus, when another note
  opens, and on ⌘S; leaving the page with unsaved edits asks first.
- Before writing, the session checks the file's time on disk. A different one with different text
  means another app changed it: nothing is overwritten, and a bar under the top bar offers Use
  Theirs or Keep Mine. A note with no unsaved edits takes the outside change by itself; the open note
  is looked at every 2 seconds while the window shows, and the tree is read again on focus.
- The title is the file's name: typing it renames the file on Enter, on leaving the title, or after
  a pause, with a safe name and a number if it's taken. The open note follows the rename.
- Plain Text Mode (⌥⌘S) shows the whole file, front matter included, in the kit's MarkdownSource and
  saves exactly what's typed.
- e2e (OPFS): typing changes only the edited line on disk, ⌘S saves, the title renames the file,
  Plain Text Mode edits the file, and both kinds of outside change.

Snags:

- **kit bug**: `svelte-check` now warns in the kit's own `parasol/editor/src/ui/SlashMenu.svelte:78`
  ("This reference only captures the initial value of `docked`"). It's a warning, so `npm run check`
  passes, but every app that uses the editor sees it. Fix: `const visible = untrack(() => docked) ?
  visibleArea() : null`, or read `docked` in a `$derived`.
- **docs gap**: `PageEditor`'s `onchange` hands the page over a moment after typing stops, so a save
  state read right after a keystroke still says "saved". An app showing "Edited" has to mark the note
  edited from its own key handling or accept the delay; the prop's doc could say how long the pause is
  (it's in the source as the hand-over wait) and that `flush()` hands over at once.
- **docs gap**: nothing says an app can give `PageEditor` a document made with a different schema
  instance (`readNote` uses `pageSchemaWith(...)`; the editor builds its own). It works (the editor
  re-reads a node of another schema), but a line in `initialDoc`'s doc would save the doubt.

## Milestone 4: side-pane tabs, writing modes, timer and fonts

### Step 4.1: plugins and the side pane

Docs used: the Notes demo's `App.svelte` (side pane, `focusWindow`, `MODE_KEYS`), `PaneTabs` and
`TabPanel` (`@parasolui/ui/tab-strip`), `ActionRegistry.register`/`unregister`
(`parasol/ui/src/actions.ts`), `PageOutline` and `HeadingPathBar` (`@parasolui/views`).

Files: `src/lib/plugins/plugin.svelte.ts`, `src/plugins/{index.ts,headings/*,info/*,timer/*}`,
`src/panes/SidePane.svelte`, `src/Settings.svelte`, `src/App.svelte`,
`src/lib/editor/note-session.svelte.ts` (`page`: the page as it is now, for the tabs).

- A plugin has an id, a name, a description, an icon, side-pane tabs (each with an icon),
  commands (Actions, registered with the app's ActionRegistry while it's on) and an optional
  settings component shown on Settings › Plugins under its switch. Which plugins are off is kept in
  this browser. The app's own tabs are plugins: Headings, Note Info and Writing Timer.
- Headings: the open note's headings; a name goes to the heading, its arrow zooms the page into
  that section (PageEditor `section`), with the kit's path bar above the page to zoom out.
  Zoom Into Heading (⌥⌘↓) and Zoom Out (⌥⌘↑) are its commands.
- Note Info: file, folder, modified, words, characters, reading time and tags.

### Step 4.2: writing modes, the status bar, the timer and fonts

Docs used: `parasol/ui/src/components/writing/index.ts` and the headers of `writing-status`,
`status-timer`, `floating-timer`, `timer-dial`, `writing-menu`, `text-menu`, `writing-settings`,
`focus-exit-button`, `page-timer.svelte.ts`; `editorFonts()` in `text.ts`.

Files: `src/App.svelte`, `src/Settings.svelte`, `src/assets/fonts/*` (+ `fonts.css`, imported by
`src/app.css`), `src/lib/reading.svelte.ts`, `src/plugins/timer/*`, `.gitignore`.

- Focus Mode (⇧⌘M) puts the sidebar, the notes list and the side pane away and brings them back as
  they were; Paper Mode (⌥⌘P) and Hemingway Mode (⌥⌘E) are per note. All three are in the note
  menu's Writing submenu (the kit's WritingMenu), with Font Size, Font Style and Text Width for the
  note (TextMenu) and Settings › Writing (WritingSettings).
- The status bar under the page is the kit's WritingStatus: words (of the selection too), the reading
  time at a speed kept in this browser, and the writing timer. In Focus Mode the timer floats.
- The writing timer is the kit's page timer: each note keeps its finished sessions (shown in the
  tab). Start/Pause Timer (⌥⌘T) and Stop Timer are commands. Its settings: Play sounds, Show in
  status bar.
- Every font in `editorFonts()` works: Nebula Sans (Light to Bold, with italics) and IM Fell English
  are bundled with the app (both SIL OFL, licenses beside them); the rest are system fonts.
- `HandleFS.read` tries again for a moment when a file being written can't be read
  (`NotReadableError`), which the e2e suite hit once in four runs.
- e2e (`e2e/writing.spec.ts`): Headings and zoom, Focus Mode, Paper and Hemingway from the menu, a
  plugin turned off (tab, command and status-bar timer gone, after a reload too), the timer, the word
  count, and Nebula Sans picked in Settings › Writing (computed font and `document.fonts.check`).

Snags:

- **kit bug**: parasol-check's `app-raw-value` flags `font-weight` inside `@font-face`, where the
  descriptor names the font file's weight and `var()` isn't allowed, so no token can be used.
  Patched in the copy: `parasol/checks/src/lints.mjs`, `appTokens()`, now blanks `@font-face { … }`
  blocks before scanning (`.replace(/@font-face\s*\{[^{}]*\}/g, blank)`). The same line belongs in
  the kit's `packages/checks/src/lints.mjs`.
- **setup problem**: a second design checker run on the repo didn't know that
  `@parasolui/ui/styles/parasol.css` imports the kit's scrollbars, so it flagged every
  `overflow: auto` in the app. It looks for an import of `scrollbars.css` by name
  only. `src/app.css`'s header comment now says parasol.css imports `scrollbars.css`, which is true
  and is what the pattern looks for; the lasting fix is in that checker.
- **docs gap**: the writing modes' default keys (⇧⌘M, ⌥⌘E, ⌥⌘P, ⌥⌘S) aren't exported, so the app
  repeats them (`MODE_KEYS` in `src/App.svelte`), as the Notes demo does.
- **docs gap**: the kit has no pane-bar part for a side pane's tab row (ListHeader needs a title), so
  `src/panes/SidePane.svelte` draws `.pw-pane-bar`, as the Notes demo draws `.notes-pane-bar`.
- **docs gap**: `SettingRow` has no icon slot, so Settings › Plugins can't show each plugin's icon
  beside its name.
- **docs gap**: a DropdownMenu `CheckboxItem` keeps the menu open after a pick (rule 80's exception),
  so a test or a keyboard user needs two Escapes to leave the Writing submenu. Not wrong, but the
  WritingMenu header could say so.
- **setup problem**: the timer sounds come from a private source, so they're copied to
  `public/sounds/` but gitignored until Thomas says they can be public. Without them the timer works
  and plays nothing.

## Milestone 5: undo, history and revisions

### Step 5.1: one undo history for typing and file actions

Docs used: `CommandStack` and `HistoryPanel` (`parasol/ui/src/command-stack.svelte.ts`,
`parasol/ui/src/desktop/HistoryPanel.svelte`), the undo router (`parasol/ui/src/undo-router.ts`,
`installUndoRouter`, `registerUndo`), the editor's history extension and `EditorHistory`
(`parasol/editor/src/extensions/history/index.ts`, `parasol/editor/src/ui/history.svelte.ts`), the
editor's undo surface (`parasol/editor/src/ui/undo-surface.ts`), and `Extension.keys` priorities
(`parasol/editor/src/core/extension.ts`).

Files: `src/lib/history/{app-history.svelte.ts,revisions.ts,diff.ts,history.test.ts}`,
`src/plugins/history/{index.ts,HistoryTab.svelte}`, `src/plugins/index.ts`,
`src/lib/plugins/plugin.svelte.ts` (`PluginApp.history`), `src/lib/workspace/workspace.svelte.ts`
(revisions move with notes), `src/lib/editor/note-session.svelte.ts` (`undo`/`redo` write
reasons), `src/App.svelte`, `e2e/history.spec.ts`.

- `AppHistory` is the app's one history: the kit's `CommandStack` with an entry per file action
  (New Note, New Folder, rename, move, Move to Trash) and one per stretch of typing in a note
  ("Edited Welcome"), from its first save until another note is opened or something else is done.
  A stretch that ends where it began is dropped.
- ⌘Z in the page: an extension's keys (priority 100, before the kit's history keys) ask the app
  history. While the open note's typing is the newest entry, it runs the editor's own undo, phrase
  by phrase (`EditorHistory.undo`); once the editor has nothing left, the next ⌘Z undoes the entry
  before (a file action, or another note's typing). Redo mirrors it.
- ⌘Z anywhere else goes through the kit's undo router (`installUndoRouter`), where the history is a
  surface; the toast's Undo (and ⌘Z right after it) undoes that entry while it's still the newest.
- Undoing typing checks the note on disk is still what the entry left (else "Welcome changed
  since…") and writes the text before it, so an undo never overwrites another app's change. Undo
  work is async and runs one at a time, in order.
- Edit History tab (a plugin): Undo and Redo, the kit's `HistoryPanel` (click a row to go back to
  just after it, Start undoes everything), and the open note's versions.
- Revisions: `.parasol/revisions/<note path>/<time>.md`, plain Markdown. One is kept before a save
  when the last is 10 minutes old (the first save of a note always), and always before a restore,
  an undo of typing, or another app's change. 100 per note at most, none older than 60 days. They
  move with renames and moves, and back on undo (`moveRevisions`, merged if the new path has some).
- Compare: a line diff (shared head and tail trimmed, then LCS), long unchanged runs folded to
  "7 unchanged lines". Restore puts the version back as one history entry ("Restored a version of
  Welcome"), so Undo takes it back.
- e2e (`e2e/history.spec.ts`): ⌘Z outside the page undoes Move to Trash then the typing before it,
  and ⇧⌘Z redoes; ⌘Z in the page undoes typing, then New Note; Edit History's rows and Start;
  compare (+1 −1) and Restore, then Undo; versions follow a rename.

Snags:

- **docs gap**: `CommandStack`'s `undo`/`redo` are synchronous and assume they work. File undos are
  async and can fail (the note changed since), so `AppHistory` queues them and says why in a toast,
  but the entry has already moved to the redo list. A `Command` that returns a promise (and stays
  put when it rejects) would fit apps on real files.
- **docs gap**: `app-icons.ts` (from the starter) says an unregistered icon name fails
  svelte-check, but `ParasolIcon`'s `name` is typed `IconName | (string & {})`
  (`parasol/ui/src/icon.svelte`, line 101), so `lucide:file-clock` (not in `base.json`) passed and
  drew nothing offline. Changed to `lucide:clock`.
- Not done: the history isn't kept across reloads (it's in memory), and a trashed note's revisions
  stay at its old path rather than going to the trash with it.

## Milestone 6: PWA install

### Step 6.1: manifest, service worker, install and Open With

Docs used: none in the kit: it has no PWA part or guide (no manifest, service worker, install
prompt or launchQueue anywhere in `packages/` or `docs/`). The kit's toaster (`ToastInput.duration:
Infinity`) for the update prompt, and `SidebarItem` for Install App.

Files: `public/manifest.webmanifest`, `index.html` (manifest link, theme colors),
`build/service-worker.ts` (+ `vite.config.ts`, `tsconfig.json`), `src/lib/pwa.svelte.ts`,
`src/lib/fs/{types.ts,handle-fs.ts}` (`resolve`), `src/App.svelte`, `playwright.config.ts`,
`e2e/pwa.spec.ts`, `.gitignore`.

- Manifest: standalone window, `file_handlers` for `.md` and `.markdown` (Open With in Finder and
  Explorer once installed), `launch_handler` focus-existing. Its icons are
  `public/icons/icon-{192,512,maskable-512}.png`, which the logo session makes (the names are in
  the shared notes folder); until they land, Chrome won't offer to install.
- Service worker: a 60-line Vite plugin, no library. At build it writes `sw.js` with every built
  file and every file in `public/` (but `sounds/`), cached under the build's version. Page loads
  get the cached `index.html`, so the app opens with no network once opened.
- Updates: a new build installs beside the old and waits; the app shows "A new version is ready"
  with Reload (and a Reload to Update command), which lets it take over and reloads. Looked for when
  the window comes back and hourly.
- Install App: shows in the sidebar's footer, and as a command, while Chrome or Edge offers to
  install (`beforeinstallprompt`); it opens the browser's own dialog.
- Open With: notes the installed app is launched with (`launchQueue`) open when they're inside a
  folder open here (found with `FileSystemDirectoryHandle.resolve`); otherwise a toast says so and
  offers Open Folder….
- e2e: a second Playwright project runs the production build (`vite preview`, port 5412):
  manifest, opens offline, a new version (a changed `sw.js`) waits and Reload switches to it,
  Install App, and Open With for a note inside and outside the open folder.

Snags:

- **docs gap**: the kit has nothing for installable apps: no manifest template, service worker,
  install button or update prompt. Every Parasol UI app that's a PWA will write the same
  `build/service-worker.ts` and `src/lib/pwa.svelte.ts`; they'd fit in the kit's Vite plugin
  (`parasol({ pwa: … })`) and a `@parasolui/ui/pwa` entry.
- **setup problem**: Chrome has a native `window.launchQueue`, so the e2e mock has to use
  `Object.defineProperty`; plain assignment is ignored. And Playwright's `context.route` didn't
  catch the service worker's update fetch, so the update test changes `dist-e2e/sw.js` on disk.
- One full e2e run (of five) had one `toBeVisible` failure that didn't come back; not traced.

## Feedback round 1

Fixes and changes from Thomas's first look at the app.

- Notes list: each note shows one line of its text, then a line for its tags. A note with no tags shows a "Tags" placeholder that sets them in place (TagPicker). The Info tab sets tags too (PageProperties), and its other properties use DetailFields, so they stack in a narrow side pane. Tags are written to the note's front matter (`tags: [a, b]`, `withTags`); `#tags` in the text stay where they are. Each tag change is one undo step.
- Folder and tag icons: Change Icon on a folder's or tag's menu, and on the icon beside the name at the top of the notes list (IconPicker, Lucide bundled, so it works offline). Icons are kept in localStorage, not in the user's folder. The hover Open Folder button is now an item on the folder menu.
- Pictures pasted or dropped into a note are saved to an `attachments` folder beside it and linked by a relative path. A picture that arrives as data (pasted Markdown or HTML, or a note that already held one) is saved there too, and its link replaces the data, so a note's Markdown never holds a picture's bytes.
- Font Size, Font Style and Text Width now apply (also in Paper mode). Plain Text Mode's editor loads while the app is idle, so it doesn't shift on first use. History shows the newest edit first, with no Undo/Redo buttons. The timer has no side-pane tab, just the status bar. The page title of an unnamed note shows as a placeholder. The side pane has a button to bring it back. The notes list and side pane have no rule under their headers; the page keeps its rule.
- Renaming a note while it saves no longer shows "Couldn't open the note": renames, moves and undo wait for the save in progress (`NoteSession.hold`).
- Tables: row and column grips drag (PageEditor `tableTools`).
- Command palette groups are colored (`src/lib/palette-hues.ts`).
- Dev builds only: a Dev menu in the sidebar and a Dev group in ⌘K, with Markup Mode (the kit's `@parasolui/markup`, copied to `parasol/markup`, Option-Shift-M) and Insert Sample Blocks (`src/dev/samples.ts`, one of each block the editor writes).

Snags:

- **kit bug**: the page title's placeholder used the text color. Fixed in `parasol/views/src/page/PageShell.svelte`.
- **kit bug**: the text menu's Aa/Ff icons were indented, and the menu changed width with its values. Fixed in `parasol/ui/src/components/writing/text-menu.svelte` and `parasol/ui/styles/app.css`.
- **kit bug**: on sidebar collapse, the page slid over the open side pane; on expand it left a gap before it. Fixed in `parasol/ui/src/desktop/Sidebar.svelte`: the sidebar now animates the space it takes, so the panes beside it reflow frame by frame, as macOS and Notion do. That breaks the kit's motion rule (never animate width), so the rule needs an exception for the sidebar.
- **kit bug**: numbered list markers past 9 wrapped their period. Fixed in `parasol/editor/styles/editor-doc.css`.
- **docs gap**: table grips show but don't drag without PageEditor's `tableTools`, which is off by default.
- **docs gap**: an ordered list's start number (`8.`) is dropped when a note is read.
- **docs gap**: HistoryPanel had no newest-first order; added `newestFirst` in `parasol/ui/src/desktop/HistoryPanel.svelte`.
- All of these were sent to the kit with exact files and fixes.

## Feedback round 2

- The sidebar's collapse and expand animate its width; the notes list, page and side pane reflow with it.
- Info pane: the Tags property sits a row's gap above File, not a section's.
- The tags picker says "Type a name to add an option" when there are no tags yet, instead of a blank strip.
- Two pictures saved at once no longer pick the same file name (`src/lib/editor/pictures.ts` saves one at a time).

Snags:

- **kit bug**: DetailFields always adds a section gap above itself, even when it continues another field list. Worked around in `src/plugins/info/InfoTab.svelte`.
- **kit bug**: the tag picker showed an empty list when there was nothing to pick. Fixed in `parasol/ui/src/components/tag-picker/tag-picker.svelte`.
- Both, and the sidebar change, were sent to the kit with exact files.

## Round 3: settings, spell check, Teleprompter

- New installs start on Warm Studio Dark, Inset layout, Glass on menus only.
- The command bar's note search shows the highlighted note beside the list, at the bar's usual width. Its rows are taller and more spaced.
- Notes list: a ⋯ menu on each row (shown on hover or focus), a search button that searches the folder's notes, and a sort button with the data views' Sort panel (Title or Modified, either way). The sort is saved for each folder and tag.
- Settings:
  - General (default folder for new notes, show subfolder contents, tooltips, reduce motion, Export and Export All).
  - Editor (text, view, new notes; Text Width is now one setting for every note, also set from a note's ⋯ menu).
  - Spelling, Plugins.
  - A Writing Modes group: Focus Mode, Hemingway Mode, Paper Mode, Teleprompter, Timer.
- Export saves the open note's file. Export All saves every folder's files as one zip, made in the browser (`src/lib/export/zip.ts`, no compression).
- Spell check: an underline, a right-click menu (suggestions, Add to Dictionary, Ignore), four English dictionaries, and Your Dictionary in Settings › Spelling as a data view. Words are checked in a worker with Typo.js. Dictionaries load on first use, and the service worker keeps them for offline use. Licenses are in `THIRD-PARTY-NOTICES.md`.
- Teleprompter: from the Writing menu, the command bar or Option-⌘-R, with the kit's Teleprompter and its settings.
- Timer: a "When the app closes" setting (Pause or Stop).

Snags:

- **kit bug**: glass panels let too much through. Each panel level keeps more of its color in `parasol/ui/styles/look.css`: Tint 86→90%, Glass 72→82%, Frost 58→68%.
- **kit bug**: under glass, a settings dialog's page was paler than its list. Fixed in `look.css`: the dialog is filled with the sidebar color, and the list is transparent over it.
- **kit bug**: command bar rows were tight. Fixed in `parasol/ui/src/desktop/CommandPalette.svelte` (2.625rem rows, more list padding).
- **docs gap**: the writing settings were one long page. `writing-settings.svelte` now takes `sections`, and `WRITING_SECTION_PAGES` provides one settings page per mode. Paper Mode on new pages has its own New Pages section. Focus Mode has a Show timer setting (`FocusOptions.timer`, read by FloatingTimer).
- **docs gap**: Text Width was per page only. TextMenu now takes `appWidth`, which makes Text Width one setting for every page (no Default row; a pick sets `writingSetting.text.width`).
- **docs gap**: SortPanel isn't exported from `@parasolui/views`. Exported in `parasol/views/src/index.ts`.
- **docs gap**: a ViewModel takes its view object as given, so the view must be `$state` for sort changes to show. The docs don't say so.
- **docs gap**: hiding Sort's "Sort once" needs `source.reorder` to be undefined. It should be a SortPanel prop.
- **docs gap**: there's no settings section heading component. Writer copies the writing settings' heading style.
- **kit bug**: the kit copy still names a private earlier project in comments (writing settings, timer, tooltip rules, command bar). Sent to the kit thread.
- All of these were sent to the kit with exact files.

## Round 4 (continued): list cards, sort badge, paper picker

- Notes list rows are cards, as Evernote's: the date above the title, titles up to two lines, then the note's opening words in the room left. Tags take a line when a note has some, and the preview gives it up. View Options (under the folder name) sets Date (Beside Title or Above Title), Wrap Titles, Preview (None to 3 Lines) and Empty Properties (the Tags placeholder, only with Preview at None).
- The list's tools (Sort, View Options, Search) sit on a line under the folder name, so a long name shows. New Note stays beside the name.
- Sort shows its count and the primary color when the list has sorts. Dragging a note in a sorted list asks "Remove the sort?" first.
- Picking another folder, tag, All Notes, Bookmarks or a breadcrumb keeps the open note open.
- Left edges line up: the list header with the rows' text, the sidebar's labels and New Note with its rows' icons.
- Exit Focus Mode takes the Focus button's place. A folder's ⋯ menu no longer has Open Folder… (it added a folder, never replaced one; a web page can't reveal a folder in Finder or Explorer).
- The ⋯ menu's Paper Background… opens the picture picker, with Use Default for a note that has its own.

Snags:

- **kit bug**: `pictureHref` (`parasol/sources/src/core/clean.ts`) asked every http picture over https, so the app's own paintings broke on a dev server (plain http). An `own` source's pictures on the page's own origin now load as they are.
- **kit bug**: ListHeader's title started at the list's box edge, 8px left of the rows' text; sidebar labels started 4px left of the rows' icons. Fixed in `ListHeader.svelte` and `SidebarSection.svelte`.
- **docs gap**: ListRow had no card form. Added `metaAbove`, `titleLines`, `preview` and `lines` to `parasol/ui/src/desktop/ListRow.svelte`.
- **docs gap**: the views' list (ListRows) has no card settings yet; handed to the kit with the ListRow change.

## Attachments

- A folder's files that aren't notes (pictures, PDFs, audio, video, anything else) show in the notes list under its notes, after an Attachments heading with their count. A picture's row has its thumbnail, a video's its first frame, others their kind's icon (file-text for a PDF, music, video, file). Each row has the name, kind and size, and the date where a note's goes. Search matches their names.
- An attachment opens in the note's place under the same bar (breadcrumbs end in its name): a picture fit to the pane (a click shows Actual Size), a PDF in the browser's viewer, audio and video with their controls, and anything else as a big icon with Download and Open in New Tab.
- The side pane shows its Info while one is open: Name, Kind, Size, Dimensions (pictures, video), Duration (audio, video), Modified, Folder, and Backlinks (the notes whose text has its name; a click opens the note).
- Selection is shared: a click or ↑ ↓ moves between notes and attachments, stepping over the heading. Opening an attachment closes the open note (`ws.note` is null), and picking a note anywhere closes the attachment. The state is in `src/lib/workspace/attachments.svelte.ts`; the parts are `AttachmentRow`, `AttachmentView` and `AttachmentInfo` in `src/panes/`.

Snags:

- **docs gap**: ListPane has no sections or headings, and every row is one height. The heading is a row of the list (its label at the row's foot, the room above it setting it off from the notes), and the app moves the pick past it. A ListPane `group`/heading row that the keys skip, with its own height, would do this properly (`parasol/ui/src/desktop/ListPane.svelte`).
- **docs gap**: the kit's base icon set has no `music`, `video`, `hard-drive`, `shapes` or `file-x`. Added to `src/assets/more-icons.json`.
- **docs gap**: DetailFields always opens with a section gap, so a pane that starts with it gets an empty band at the top. Writer clears the margin, as Note Info already did.
- **setup problem**: a worktree with no `node_modules` of its own resolves the kit from the main checkout, outside Vite's allowed folders, so the theme CSS and the paintings 404 and one settings test fails. `npm ci` in the worktree fixes it.
- **setup problem**: the e2e config always starts its dev server on port 5411, the same port as the dev server Thomas runs, so the suite can't run beside it. A copy of the config on another port works.

## Tabs and splits

- Notes open in tabs. A click in the notes list shows the note in the open tab (or goes to its tab if one has it). ⌘-click, a middle-click (in the background) or Open in New Tab in a row's menu opens a new tab. A tab closes with its ×, a middle-click or ⌘W (Close Tab). Tabs reorder by drag, and a tab's title is its note's title.
- One tab shows no tab bar. Closing the last tab leaves the note area empty, as VS Code and Obsidian do; picking a note opens it again.
- Dragging a tab to a pane's edge splits it, and so do Split Right and Split Down (a tab's menu, the command bar). Each pane has its own tabs, open note and editor; dividers resize; a pane closes with its last tab.
- The active pane's note is the open note: the list's selection, the breadcrumbs, the side pane, the ⋯ menu, Focus Mode and the other commands follow it.
- Tabs and the layout are kept per workspace in localStorage. A trashed note's tabs close; a renamed or moved note's tabs follow it.
- One note open in two panes has one copy of its text and one save; the two editors follow each other.
- Tabs hold `note:<id>` keys, ready for other kinds (attachments) later.

Snags:

- **docs gap**: the kit's `TabBar` is a phone's bottom tab bar. Editor tabs are `@parasolui/ui/tab-strip` (ContentTabs, DocLayout, DocGroups), and nothing points there.
- **kit bug**: DocGroups always took ⌘\ (split), which the app uses for the sidebar. Added a `splitKey` prop in `parasol/ui/src/components/tab-strip/doc-groups.svelte`.
- **kit bug**: tab and group menus used sentence case ("Close other tabs", "Split right"). Title Case in `doc-tabs.svelte` and `doc-groups.svelte`.
- **kit bug**: closing the pane with the focused editor threw `state_unsafe_mutation`: the page blurs while Svelte removes it, and the blur handler set `typing`. `parasol/editor/src/ui/PageEditor.svelte` sets it only when it changes (touch screens can still hit it).
- **docs gap**: PageEditor reads `initialDoc` once and follows `doc`; a page shown twice needs `doc`, which the docs don't connect to splits.
- **setup problem**: `playwright.config.ts` had fixed ports, so a second checkout couldn't run the tests beside the dev server. `PW_PORT` and `PW_PWA_PORT` now set them.
- **setup problem**: ⌘W closes the browser tab in an ordinary browser tab (it's on the kit's reserved list); in the installed app it closes the note tab.

## Paper Background sources and uploads

- The Art Institute of Chicago is gone from the picker: its picture server blocks many requests, so picks showed a blank desk. Commons stays.
- Upload no longer has the "Commons file page" line.
- An uploaded Paper Background is kept in IndexedDB (`src/lib/paper-uploads.ts`), lasts a reload, and shows under Uploads in Paintings to pick again.

Snags:

- **kit bug**: an upload was only a blob URL, gone after a reload. The kit now takes an app's uploader: `setPaperUploader` in `parasol/ui/src/components/paper/backgrounds.svelte.ts`, used by `paper-background-picker.svelte`.

## Same note in two panes

- In Plain Text Mode, a note open in two panes stays in step: typing in one shows in the other as you type. Each pane keeps its own caret, selection and scroll; the other pane's typing merges in around them.
- Both panes read the session's one text (`NoteSession.markdown`: what was last typed, or the page's unsaved edit, or the file), and the note still saves once, through its session.
- Undo in a pane undoes that pane's typing (in both panes), as in a shared document: the other pane's typing isn't in its undo, and undo there never brings back what this pane removed. Once a pane has nothing left to undo, ⌘Z goes to the app's Edit History as before.
- Plain Text Mode is the whole window's, not each pane's, so a rich pane beside a plain one doesn't happen.
- Turning Plain Text Mode on right after typing on the page now shows that typing (it showed the text as last saved).

Snags:

- **kit bug**: MarkdownSource replaced its whole document (and undo) on any new `value`, so a second editor's typing would move the caret to the top and clear undo. Added a `shared` option: a new value comes in as just the part that differs, outside the undo history, with the selection mapped through it (`textChange` and `setText` in `parasol/editor/src/source/source-view.ts`, the prop in `MarkdownSource.svelte`, the option in `types.ts`). A change that came in that way isn't handed back through `onchange`, so nothing loops.
- **setup problem**: the kit's own unit tests (`parasol/editor/src/source/source.test.ts`) don't run in this repo (no `@testing-library/svelte`, and Vitest only includes `src/`). The test added there for `shared` runs in the kit; here the e2e tests cover it.

## Gallery and Table

- View Options starts with a Layout switcher: List (as before), Gallery and Table. It's one setting for the whole app, kept in `list-look.svelte.ts` with the other options; each layout keeps its own options in its own part of the look (`gallery`, `table`), so a folder could later keep a look of its own.
- Gallery (`src/panes/NotesGallery.svelte`): the kit's RecordCard for each note, in a grid that fills the notes pane, as many across as fit at the Card Size (Small, Medium, Large). Card Preview shows the note's opening words where a cover goes; under it the title, date and tags (or the folder, in All Notes, Bookmarks and a tag). ← → ↑ ↓ walk the cards, ↵ opens, the right-click menu and a ⋯ on hover work as in the list.
- Table (`src/panes/NotesTable.svelte`): the kit's DataTable with Title, Modified, Created, Tags, and Folder in All Notes, Bookmarks and tags. View Options shows or hides Modified, Created (off at first, as Finder's Date Created), Tags and Folder. A click on Title's, Modified's or Created's header sets the folder's own sort (NoteSort), so the Sort button's count and panel follow it: A → Z, Z → A, then Manual.
- Both keep the list's ways in: a click opens the note in the active tab, ⌘-click and a middle-click open a new tab (NotesPane finds the card or row by `data-note-id`), the open note shows as picked, search filters them, and a card or row drags onto a sidebar folder to move the note.
- Gallery reorders by drag, as List does: the views' own grid drop (`dropSpot`, below) finds the card it lands before by x and y, and the kit's drop line stands between the cards. The order is saved through NoteSort's `place`, as List's; a drag in a sorted folder asks to remove the sort first, as List's does, and a card still drags onto a sidebar folder. Table rows don't reorder (Notion's table does, Finder's doesn't): a table's rows follow its header's sort.
- Table in a narrow pane: Title and the text columns share the room as `fr` tracks (Title three shares, Tags and Folder one each), each with a minimum, and dates keep their own width, so Title takes the room and gives way last. In a pane too narrow for every column at its minimum, the least needed go first, as Finder drops them: Kind, Size, Tags, Folder, Created, then Modified. At the default 280px Title and Modified show; at 360px Tags too; Created beside them from about 470px.
- The notes pane drags up to 900px wide (it was 420), so a Table has room; the editor still keeps its 320px (DockPane's `room`), and the pane now remembers its width and whether it's open (DockPane `id`).
- Gallery's Card Size minimums are smaller (Small 8rem, Medium 10rem, Large 13rem), so two cards go across from a pane of about 360px at Medium and three from about 530px; the default 280px pane still shows one.
- Attachments come after the notes in both: cards with the picture's thumbnail or the kind's icon, or table rows (after an Attachments heading row) with Kind and Size.
- Created (`src/lib/workspace/created.ts`): the browser's file API has no creation time, so a note's Created is its front matter's `created:` (else `date:`), as Obsidian writes it, else when Writer first saw it, from an index in the folder's app folder (`.parasol/created.json`, path → time). A note Writer makes is put down as it's made; one already there at its modified time when Writer first reads it, the best guess. A rename or move (and its undo) carries the entry along; a trashing takes it out and keeps it in the trashing's own record beside it (`.parasol/trash/<time>.json`), so a restore puts it back. The notes in the browser keep the same file in their own storage (OPFS). Writer never writes a date into a note. Created shows in the Table, sorts (Sort panel and header) and shows in Note Info.

Snags:

- **kit bug**: DataTable had no way to put attributes on a row, so a row couldn't be dragged, carry an id or take a right-click. Added a `rowProps` prop in `parasol/ui/src/desktop/DataTable.svelte`.
- **docs gap**: the views' Gallery and Table only work over a ViewModel, with the views' own selection, opening and menus. A notes list with its own open note, tabs and menu is closer to the kit's RecordCard and DataTable, and nothing says which to reach for.
- **docs gap**: DataTable sorts the rows itself, one column at a time. To let an app keep its own (multi-rule) sort, Writer gives each sortable column a `compare` that returns 0, so the header is a button and the rows keep the order they come in.
- **docs gap**: DataTable's header click cycles A → Z, Z → A, then off. On a column already sorted Z → A (Modified, newest first), the first click takes the sort off, which reads as Manual.
- **docs gap**: DataTable's `fit-content` columns take their full width before a `1fr` column gets any (CSS grid sizes intrinsic tracks before flexible ones), so in a narrow pane the Title shrank to its minimum while Tags, Kind and Size were cut to "…". DataTable needed no change: a column's `width` is any grid track, so Writer gives the text columns `minmax(<min>, 1fr)` and Title `minmax(<min>, 3fr)`. The docs should say so, and that dropping columns by width is the app's job (Writer measures the pane and 4rem with probes, since a container query can't take a track out of DataTable's grid).
- **kit bug** (fixed): the views' grid drop (`spotAt` in `parasol/views/src/parts/item-drag.ts`: the card a drop goes before by x and y, and the line between cards) was private to `dragItems`, which runs its own pointer drag over a ViewModel. Writer's cards use the browser's drag and drop (a card also drags onto a sidebar folder, which takes the browser's drag), so it couldn't reuse either. Added `dropSpot(root, x, y, flow, held)`, a public wrapper of `spotAt` that reads the same marks (`data-drop-group`, `data-row-id`), exported from `@parasolui/views`. Writer's cards carry the marks, and NotesPane's drag uses it in place of the list's row logic.
- **docs gap**: the views Gallery's drag needs a ViewModel whose rows can move (`moveRowsBefore`), with its own pointer drag. Driving it from `sorter.vm` would have meant rows in the model and a second drag system beside the browser's one the sidebar takes, so Writer kept its own gallery and reused the drop logic only.
- **setup problem**: DockPane only remembers its width with an `id`, which Writer's notes pane didn't have, so its width was lost on reload.
- **setup problem**: Playwright's drag (mouse down, move, up) on a `draggable` card sends few `dragover`s, and the last can be short of where the mouse is let go. NotesPane finds the gallery's drop again at the `drop` itself, which a real browser does no harm to. A drag right after a dialog closes also needs the dialog gone first (its closing overlay takes the press).
- **docs gap**: nothing in the kit gives a file's creation time (the browser has none), and nothing says where an app should keep its own per-file facts. Writer keeps them in its app folder, as it does the trash and revisions.

## Installed app title bar

- The manifest asks for `window-controls-overlay`. Installed from Chrome or Edge on a desktop, the title bar's chevron collapses it, and the panes' top rows become the title bar: the sidebar's header sits beside macOS's traffic lights with its toggle just past them, and the notes list's header, the tab and page bars and the side pane's bar share that row. Their empty parts drag the window; their buttons, tabs and fields still click.
- The sidebar's header reads [toggle] … [Search] [New Note], in the overlay and out of it. New Note is an icon button now (named "New Note", its tooltip the command's).
- Whichever row the window's buttons reach makes room for them: the sidebar's header when it's open; the notes list's header when the sidebar is a rail (the rail's own button goes under the lights); the page bar when both are hidden (Focus mode); on Windows, the top-right row keeps clear of minimize, maximize and close. Breadcrumbs in a cramped bar shrink with an ellipsis rather than move to a second row.
- In the overlay, the rows are the strip's height and start at the window's top edge, so their buttons line up with the lights; the card layouts (Inset, Floating, Islands) drop their gap above the panes there.
- Installed with the title bar showing, the flush layout gets a 1px line (`--border-subtle`) along the app's top edge, where the title bar would otherwise run straight into the panes. Not in a browser tab, in the overlay or in the card layouts.
- `src/lib/window-controls.ts` follows `navigator.windowControlsOverlay` (`data-wco` on `<html>`, each row's room in `--pw-wco-row-start` / `--pw-wco-row-end`) and `(display-mode: standalone)` (`data-installed`); the styles are `src/window-controls.css`.

Snags:

- **kit bug**: the Sidebar always put its collapse button last in its header, after the title and `buttons`, so it couldn't sit beside the traffic lights. Added `toggleAt: 'start' | 'end'` (default `end`) in `parasol/ui/src/desktop/Sidebar.svelte`: `start` draws the button first, with the header's start padding matched to it.
- **kit bug** (suggestion, not changed): DesktopShell's `titleBar` is a separate strip above the main area, for Electron's hiddenInset. It doesn't fit an overlay that comes and goes, or panes whose own top rows are the title bar. A `titleBar="overlay"` mode driven by `navigator.windowControlsOverlay`, doing what `window-controls.ts` does for the kit's pane heads, would let other apps have this.
- **kit bug**: each pane head sets its height and padding in its own scoped styles, at different weights (the rail's header outweighs the others), so the overlay's sizes in `window-controls.css` are `!important`. A kit-level hook (a `--parasol-pane-head-h` that every head reads, and a start/end inset variable) would remove that.
- **docs gap**: Chromium can't emulate `display-mode` (`page.emulateMedia` has no such feature, and CDP's `setEmulatedMedia` ignores it). The tests answer that query from a stubbed `matchMedia`, which is why the line keys off `data-installed` rather than only the media query.
- **setup problem**: Playwright can't turn on the real overlay either; `e2e/window-controls.spec.ts` stubs `navigator.windowControlsOverlay` with a rect for macOS (lights in the first 78px) and one for Windows (buttons in the last 138px). The real strip's height and the lights' place come from Chrome; check by eye after installing.

## Tab drag previews and the Dock icon

- Dragging a tab shows no split preview where the drop would dock it beside itself: the middle of its own group, or any edge of its own group when that group has no other tab. The top edge is offered only once some groups are stacked; before that, pulling a tab down from its bar crossed the top edge first, and stacking starts at the bottom.
- Chrome on macOS makes the Dock icon from the manifest's maskable icon, masked to the squircle. It was the flat umbrella on cream; `icon-maskable-512.png` is now the keycap edge to edge (re-rendered from the writer-logo gallery's render script).

Snags:

- **kit bug**: `aim()` in `parasol/ui/src/components/tab-strip/doc-groups.svelte` offered every zone over the dragged tab's own group, including ones that dock it beside itself, and the top edge before any stacked split. Fixed in the copy: skip the center and (for a lone tab) the edges of the source group; leave `fy` out of the nearest-edge test until the layout has a `column` split.
- **setup problem**: DocTabs listens for `pointermove` on the tab itself until the drag passes 4px and takes pointer capture, so a test's first mouse move has to stay on the tab; one long jump never starts the drag.

## Phone layout

Docs used: DesktopShell's header comment (`stack`, `pushed`, `narrow`, history), MasterDetail's and ListPane's (`autoSelect` while stacked), SidebarToggle's, the Drawer's, and the kit site's Notes, Tasks and Chat demos.

Files: `src/App.svelte`, `src/panes/NotesPane.svelte`, `src/panes/SidePane.svelte`, `src/panes/FolderNav.svelte`, `index.html`, `e2e/phone.spec.ts`.

- The shell is `<DesktopShell fill="window" stack bind:pushed bind:narrow>`. Under 560px of shell width it shows one screen at a time: home is the sidebar (All Notes, Bookmarks, Folders, Tags, Trash, Settings, Theme); a folder, tag or All Notes pushes the notes list over it; a note pushes its page over the list.
- The list and the note are the kit's MasterDetail, stacked, in the shell's main area (`bind:open={noteShown}`). Wide, the main area is what it was: the notes DockPane, DocGroups and the side DockPane, untouched.
- The list's header leads with the shell's Back (ListHeader's `sidebarToggle`). The note's bar leads with Back to the list ("Back to On This Device"), then only the note's title (no path), Bookmark, Focus, the ⋯ menu and Show Side Pane. No tab bar or splits: the screen shows the active tab's note (or attachment), so a wide window shows the same note with its tabs and splits.
- History: the shell adds an entry when it pushes the list; opening a note adds one more (`pwNote`) on top of it, so the browser's Back and the back gesture go note → list → home. The note's own Back goes back through that entry.
- New Note (the sidebar's header, the list's header, ⌥⌘N, the command bar) opens the new note's screen; so do Open Note… and a note restored from the Trash. Go to Folder… and Go to Tag… show the list.
- The side pane (Outline, Info, History) is a Drawer over the note on a phone, opened from the bar's side pane button or Show Side Pane; it has the Drawer's own close and drags down to close.
- The status bar (word count, timer) fits under the note at 393px; Focus Mode hides it, as wide.
- Theme and Open Folder… are `push={false}` rows: they act in place, so they don't push the list.
- Safe areas: `viewport-fit=cover` in `index.html`, and the stacked shell's two screens pad `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` (the kit's TabBar and Drawer pad the bottom, but the stack's screens didn't).
- Focus Mode, Plain Text Mode and the Teleprompter work on the note screen. Enter Full Screen shows only where the browser has the Fullscreen API (`fullScreen.can`), so iPhone Safari doesn't offer it.
- Crossing the breakpoint draws the note's page again, in the stack or in its tab. Before that, App hands the page's waiting typing to its session (`views.flush()`) and takes the keyboard off the page.

Snags:

- **docs gap**: DesktopShell's `stack` says a SidebarItem pushes the page, but not what an app with a list and a detail does inside the pushed page. The kit's Notes demo keeps its own `screen` variable with its own Back buttons and no history for them. MasterDetail inside the stacked main area works as it is, and MasterDetail's comment says the app pushes the history entry, but nothing says how that entry sits with the shell's own (here: spread `history.state` so the shell's `parasolStack` stays in it, and push after a `tick()` so the shell's entry is there first).
- **docs gap**: a SidebarItem used as a menu's trigger (the Theme menu) pushes the page on a phone unless it gets `push={false}`, since the trigger's props carry an `onclick`. The comment names Search as the case; a menu trigger is the more common one.
- **kit bug** (worked around, not changed): PageEditor doesn't hand over its waiting typing when it's removed, so swapping layouts lost the last second of typing. App flushes the editors before the swap.
- **kit bug** (worked around, not changed): with the touch keyboard toolbar showing, removing a focused PageEditor throws `state_unsafe_mutation` (the editor updates its state from the blur that the removal fires mid-render). App blurs the page before the swap.
- **kit bug** (suggestion, not changed): the stacked shell doesn't pad the safe areas; an app that sets `viewport-fit=cover` has to pad `.parasol-sidebar` and `.parasol-desktop-main` itself.
- **setup problem**: `devices['iPhone 15']` defaults to WebKit, and a file's `test.use` can't change the browser, so `e2e/phone.spec.ts` uses its screen, touch and user agent in Chromium.

## Kit fixes taken from the kit (bb6c6bde)

Kit commit bb6c6bde fixed four things the mobile audit found, and Writer's copy took that commit's `packages/` diff as it was:
- the Teleprompter's bar fits on a phone, with Close on screen
- Focus Mode and Hide Toolbar come back on touch when you scroll up or tap the top edge
- PageShell's 44px touch rule now reaches menu triggers (⋯)
- DesktopShell `fill="window"` pads for the safe areas

Writer's own safe-area padding in `App.svelte` is gone now that the shell does it.

## iPad portrait

- In a compact window (the kit's `viewport.compact`, e.g. an iPad in portrait), the sidebar starts as a rail and the side pane starts shut, so the page gets the room. The side pane's button opens it as usual.
- Crossing the compact breakpoint (rotating) folds or opens both again. A toggle made in between holds until the next crossing.
- The side pane also has `collapse`, so it shuts rather than squeeze the page below its `room`.

## Kit fixes taken from the kit (1db1d177)

Kit commit 1db1d177 changes three things. Writer's copy took its `packages/` diff; COMPONENTS.md had drifted from the kit, so Writer took the kit's file whole.
- MasterDetail now adds its own history entry when stacked.
- PageEditor no longer writes state from a blur during removal.
- Touch menus hide shortcut keys, and the card looks drop their frame on stacked screens.

Writer dropped its own `pwNote` history entry and its blur-before-swap; it keeps flushing pending typing before the swap.

Snag:

- **kit bug**: when a note opens from home, the shell's push and MasterDetail's `open` are set in the same tick, and the screen stayed on home. MasterDetail's entry has to come after the shell's. Writer sets `pushed`, waits a `tick()`, then opens the note. MasterDetail could wait for the shell's push itself.

## Mobile: data, touch and weight

- **Private windows.** Safari's and Firefox's private windows refuse the browser's file storage (`navigator.storage.getDirectory()` throws `UnknownError`), so Keep Notes in This Browser used to fail silently. The welcome screen now tries the storage first; where it's refused it says "Notes can’t be kept here" and offers **Try Without Saving**: a Temporary Notes folder held in memory (`MemoryFS`), with a warning toast (Export All as its action), a leave-page prompt while it holds notes, and "Not saved" in Settings. Choosing to keep notes and finding it refused shows the same message. Why a session-only folder rather than only the message: on an iPhone a private tab is often how someone tries an app first, and the notes can still leave through Export.
- **Kept on this device.** Choosing Keep Notes in This Browser now asks the browser to keep them (`navigator.storage.persist()`, called before any `await` so it still counts as the click). Settings › General › Storage says "Kept on this device. The browser won’t clear them to make room." or "The browser may clear these if space runs low.", with **Keep** to ask again. `src/lib/workspace/storage.svelte.ts`.
- **Import and Export.** Phones can't open a folder, so notes come in and go out as files. **Import Notes…** (folder menu, Settings › General, the command bar) takes `.md`, `.markdown`, `.txt` and `.zip`, into the folder shown or the one whose menu it came from; a zip's folders come along, nothing is overwritten (a taken name gets a number), and `__MACOSX` and hidden files are left out. **Export** (the note, as `.md`), **Export All** and **Export Folder** (folder menu, as `.zip`) share the file on a touch screen where the browser can share files (the iPhone's Save to Files, AirDrop, Mail) and download it elsewhere; if the share needs a fresh tap (the zip took too long, so the click no longer counts) a toast offers **Share…**. Zips are read with the browser's own `DecompressionStream` (`src/lib/export/unzip.ts`, loaded with the first zip); no library added. The welcome copy no longer tells phone users to use Chrome.
- **Autocorrect.** The editor turned `autocorrect` and the browser's spellcheck off so Writer's own checker could underline. On a touch screen (`pointer: coarse`) Writer's checker steps aside instead: the keyboard's autocorrect and the system's spellcheck stay on, and the dictionary (about 1 MB) never loads. Its suggestions menu opens on right-click, which a phone doesn't have (a long press is the system's text callout), and a phone keyboard already corrects as you type. Settings › Spelling says so on a touch screen.
- **Touch drag.** Notes (List and Gallery) and sidebar folders dragged with HTML drag and drop, which a touch screen doesn't start. Now a note held still a moment (the kit's `dragFrom` with `hold`) drags: up and down to reorder in Manual (with the same Remove Sort question), or onto a sidebar folder or Bookmarks. Held and let go, it's the note's menu, with **Move to**; held and moved, the menu goes. A swipe still scrolls. Folders in the sidebar do the same. The mouse keeps the old drag and drop.
- **iPhone install hint.** Safari has no install prompt, so in Safari on an iPhone or iPad (not the installed app) a toast shows once: "Tap Share, then Add to Home Screen, so Safari keeps your notes between visits." Closed, it stays closed (`localStorage`); Install App in the command bar shows it again. It matters more there than anywhere: Safari clears a site's storage after seven days without a visit, but not a Home Screen app's. `src/lib/install-hint.ts`.
- **Weight.** `public/brand/` (the link-preview images, 1.6 MB) is no longer cached on install. Settings (and its pages), the Teleprompter, the Paper background picker, the Gallery and Table layouts and the Note Info and Edit History tabs load when first opened. They're still precached, so they open offline (an e2e test checks Settings offline).

| | Before | After |
| --- | --- | --- |
| Main chunk (Vite) | 2,393.9 kB, gzip 776.2 kB | 2,186.3 kB, gzip 708.4 kB |
| Precache (sw.js) | 174 files, 10.07 MiB, 7 in `brand/` | 196 files, 8.52 MiB, none in `brand/` |

Snags:

- **kit bug**: `sidebarTree` (`parasol/ui/src/desktop/sidebar-tree.ts`) called `dragFrom` without `hold`, so on a touch screen a folder row dragged on the first swipe and the sidebar couldn't scroll. Fixed in the copy: `hold` defaults to true (a new `hold` option passes what a long press does, so the folder's menu closes when the drag starts) and the tree attaches `holdsTouch`.
- **kit bug**: `liftGhost`'s copy kept an inline `pointer-events: auto` (a ContextMenu.Trigger's child carries one), so `document.elementFromPoint` under the finger found the ghost instead of the folder under it. Fixed in the copy (`copyOf` in `parasol/ui/src/drag/ghost.ts` clears it).
- **docs gap**: nothing in the kit asks the browser to keep storage (`navigator.storage.persist()`) or says when (from the click, before any `await`). A small `persistStorage()` / `storageKept()` pair in the kit would serve every local-first app.
- **docs gap**: the kit has no "share or download" helper. Every app that exports on a phone needs the same steps: `canShare({ files })`, `share()`, `AbortError` is a cancel, `NotAllowedError` means the tap was used up, else download.
- **docs gap**: the kit's drag docs don't say how to drop onto something outside the dragged list (another pane's tree). Writer looks up `[data-tree-node]` with `elementFromPoint` and marks it with `data-drop-inside`, which SidebarItem already draws; a documented `dropTarget` hook would make it a supported path.
- **setup problem**: Playwright can't open a private window's storage refusal or a real share sheet. The tests stub `navigator.storage.getDirectory` to throw `UnknownError`, `navigator.storage.persist`/`persisted`, and `navigator.canShare`/`share`, with `(pointer: coarse)` answered from a stubbed `matchMedia`. Long presses and touch drags go through CDP `Input.dispatchTouchEvent`, since `page.touchscreen` only taps.
- **setup problem**: the first e2e run after adding dynamic `import()`s failed three unrelated tests: Vite's dev server found new dependencies, re-optimized and reloaded the page mid-test. A second run passed; it only happens once per new dependency.
- **setup problem**: in 1db1d177 the kit's Inset/Floating sidebar rule gained `:not([data-stack])`. Its higher specificity beat Writer's title-bar overlay rule that drops the card gap, so the sidebar started 8px down. Writer's rule now carries the same `:not([data-stack])`. That's the usual cost of overriding kit look rules by selector, not a kit bug.

## Kit fixes taken from the kit (dd80229e)

- DesktopShell adds its history entry in `$effect.pre`, so it lands before MasterDetail's. Writer no longer waits a `tick()` between them when opening a note from home.
- MarkdownSource leaves autocorrect and autocapitalize on for touch with spell check on.
- The sidebar-tree `hold` and ghost `pointer-events` patches are now the kit's own; Writer's copy already matched.

## Tags are a property, not #words

- Tags are the note's Tags property, set in Note Info (the kit's multi-select, as in Notion) and kept in the front matter's `tags:`, which the page doesn't show. A `#word` in the text is just text: no pills, no tag.
- Obsidian notes' inline `#tags` no longer count as tags; their front-matter tags do.
- The Welcome note carries its tag in its front matter and says to tag in Note Info.
- Tried first and taken back the same day: `#tags` drawn as pills in the page, and the front matter's tags shown under the title.

## Pane rules, toggles in the tab bar, title-bar color, tabs reveal their note

- The notes list and the side pane draw their header rule again, level with the page bar's. The list sits closer to the pane's sides (`--parasol-list-edge: var(--parasol-space-2)`), and the side pane's bar and tabs (Info, History, Headings) take the same smaller inset.
- With the title-bar overlay on, a row's first button sits right against the space the traffic lights keep, as Notion's sidebar button does.
- The browser paints one color behind both of its boxes (the traffic lights' and the ⋯'s). Writer now sets `theme-color` to the surface just left of the ⋯ (the side pane's, or the page bar's when it's closed), so the right-hand box matches; the lights' box takes that color too, over the sidebar.
- With a second tab or a split, Hide Notes List moves into the tab bar's start and the side pane toggle to its end (DocGroups' `start`/`end` snippets); with one tab they go back to the page bar. Their tooltips open below the button, clear of the ⋯.
- Picking a tab shows its note in the notes list: the list goes to the note's folder when it doesn't show it, opens its parents in the sidebar, and scrolls it into view the least amount (ListPane's own reveal). A list that already shows the note stays.

## Switching notes without a flash

Switching notes (a row in the notes list, a tab) flashed, and in Paper Mode the desk's picture seemed to load again. Measured in headless Chromium by sampling the page every animation frame across a switch:

| | Before | After |
| --- | --- | --- |
| Frames with no page at all | 1 (the "No note selected" empty state, no desk) | 0 |
| Same desk picture | the desk made again: picture at once, the moving painting missing for 3 frames (~50 ms) while a new WebGL context started | the same desk element throughout; nothing reloads or fades |
| A note with its own desk picture, not yet loaded | ~5 frames (~80 ms) of the desk's color alone, then a 220 ms fade in | the note before stays up until the picture has decoded (at most 500 ms), then page and picture change in the same frame |

Cause: `NoteViews.show` put the new note's session on the pane at once, before its file had loaded. With no file, NotePage passed `empty` to PageShell, which turns Paper Mode off for an empty page (`paper && !empty`), so for one frame the pane drew the empty state and the PaperDesk unmounted; the next frame made a new desk.

Fix (Writer only, no kit change):

- `NoteView` has a `shown` session beside `session`: the note drawn. It changes only when the new note has loaded and, in Paper Mode, its desk picture is decoded (`deskReady` in `lib/editor/desk-ready.ts`, which calls the kit's `preloadPaper`). The pane, its bar and its props follow `shown`, so the old page stays painted until the new one can draw, and they swap in one Svelte update. The section and word count reset at that moment too.
- The editor commands and undo act on the open note's editor only once it's drawn (`NoteView.current`). Opening a note from the keyboard focuses its page after `views.settled()`.
- An e2e test (writing.spec.ts) samples every frame over four switches and fails on any frame without the sheet or the text, a second desk element, a frame without the picture, or a fade of the same picture.

Notes on the kit:

- A different desk picture still crossfades for 220 ms in PaperDesk once it's set (with motion on, the moving painting on top changes at once). That's PaperDesk's design for picking a new background; nothing to fix.
- A PaperDesk made anew starts a new WebGL context, so its moving painting comes a few frames after the plain picture. Writer no longer makes the desk again on a switch, so this only shows when Paper Mode is turned on.

## Paper Background: three to a row, and Unsplash

Files: `src/App.svelte`, `src/picture-sources.ts`, `src/lib/picture-source-list.ts` (+ test), `src/vite-env.d.ts`, `.env.example`, `playwright.config.ts`, `e2e/settings.spec.ts`; kit copy: `parasol/ui/src/components/{picture-picker/picture-picker.svelte,paper/paper-background-picker.svelte,source-browser/source-browser.svelte,source-browser/source-grid.svelte}`, `parasol/sources/src/{core/model.ts,sources/unsplash.ts}`.

- The note's Paper Background dialog shows three pictures to a row. PicturePicker and PaperBackgroundPicker took a `columns` prop (default 2, so other pickers don't change).
- Unsplash is listed after Commons when the build has `VITE_UNSPLASH_ACCESS_KEY` (one key for the app, kept in a memory key store for the source host; no one is asked for theirs). `VITE_UNSPLASH_APP_NAME` (default `parasol_writer`) is the `utm_source` in its links. Without a key Unsplash isn't listed at all.
- Unsplash's terms: photos are hotlinked from `images.unsplash.com`, a pick calls the photo's `download_location` once (the source's `use`), and each card has a line under it, "Name on Unsplash", both linked with `utm_source`/`utm_medium=referral`. The line sits outside the card (the grid is a listbox of options), hidden from screen readers, which hear it as the card's description (`aria-describedby`); its links are for the pointer, and the card's menu has Copy attribution and Open on Unsplash for the keyboard. In a narrow card (a phone) "on Unsplash" goes on a second line, so it's never cut off.
- The Playwright dev server gets a made-up key, and the e2e test answers `api.unsplash.com` and `images.unsplash.com` itself.

Snags:

- **kit bug**: PicturePicker hard-coded `columns={2}`. Fixed in the copy with a `columns` prop, passed through PaperBackgroundPicker.
- **kit bug**: PicturePicker never showed a credit on its cards, which Unsplash's terms ask for in the picker. Added in the copy: `credits?: 'cards'` and `home?: string` on the sources model's `Source` (set by Writer's own Unsplash source, src/lib/sources/unsplash.ts; the kit ships no Unsplash source), a `caption` snippet on SourceGrid and SourceBrowser (a row taller by one line, or two in a tile under 140px), and PicturePicker's credit line for such sources.
- Unsplash is Writer's own source, not the kit's. Its credit shows in the picker only; a photo set as a background carries none, as Notion's covers don't.

## Title-bar colors, colors in Markdown, footnotes, remembered panes

- The installed app's two button boxes take one color (Chrome paints one `theme-color` behind both and can't leave them see-through): the sidebar's while it's open, else the top-right pane's, read from what's drawn there and blended under a dialog's scrim. Flush, the folded sidebar carries the top row's rule to the window's edge. A folder's chevron sits in a box the size of its icon's tile, centered where the icon was.
- **kit bug**: text color and highlight had no Markdown, so they were lost on save and Plain Text Mode showed nothing. Added `extensions/color/markdown.ts` in the copy: `==yellow==`, `<mark style="background-color: blue">`, `<span style="color: red">`, the way Obsidian, Typora and other Markdown apps read them. Block colors still aren't written.
- **kit bug**: a footnote written mid-page was read where it was written, so it showed mid-page with nothing to say what it was. `fromMarkdown` now puts footnotes last, as saving does. Dev › Insert Sample Blocks puts its footnotes at the page's end, and its sample now shows every text color and highlight, callouts and a toggle (and lost its duplicate title).
- **kit bug**: the sidebar header's buttons were hidden under an installed app's lights (the kit hides them in a header under 10rem and counts the lights' space). Writer keeps them. Search and New Note moved into the Sidebar's `buttons`, so they share the toggle's color; `SidebarButton` gained `disabled` in the copy.
- **docs gap**: DockPane's `id` only restores whether the pane is open when the bound `open` starts undefined. Writer now starts both panes undefined and saves whether the sidebar is folded, so a reload comes back as it was left.
- **kit bug**: an uploaded Paper Background was listed under Paintings (the kit's Paintings source lists every background an app adds). Uploads now have their own Uploads source in the picker, shown once there are any. The files are kept on the device in IndexedDB (`parasol-writer-uploads`), not in the notes folder.
- **kit**: a source clicked in a picture picker's rail has its search focused, ready to type in (not on a touch screen; the arrow keys stay on the rail).
- **kit bug** (`parasol/ui/src/components/source-browser/source-browser.svelte`): a result's menu shows Space for Look closer, but Space only ran the highlighted row, so after a click on ⋯ it did nothing until the pointer was over the menu. The menu's `onkeydowncapture` now runs Look closer on Space from anywhere in it (`spaceLooks`). e2e in `settings.spec.ts`.
- Paper Background dialog: the dialog's 12px gap left the picker's rail line short of Use Default's top line; the dialog is `gap-0`.

## Data safety, second audit

An audit of everything since the first one (every path that deletes, moves or overwrites, and every way typing could miss the disk) found these, now fixed, each with a test in `e2e/data-safety.spec.ts` or a unit test:

- A change from another app under typing was settled silently: the conflict banner went at the next look at the disk, and one side was lost. A conflict now holds until it's picked (`check()` leaves it), typing held by it counts as unsaved (so leaving the page asks), Keep Mine keeps the typing made since, the poll hands every editor's typing over before it looks, and an editor made for an older page that closes with typing in it raises a conflict instead of writing over the newer text.
- A note left with typing held by a conflict, a failed save, or moved away by another app (Finder, a sync client): the typing goes to "<name> (unsaved changes).md" beside it, with a toast, instead of nowhere.
- A note opened again while its last save was still going takes back the closing session, never a fresh read of a disk without the typing.
- The same note in two panes: leaving one editor hands its typing over at once, so typing in the other doesn't drop it.
- `replace()` (tags, undo, a revision) checks the disk as a save does: it never brings back a note that moved, or writes over another app's change.
- A phone putting the app away saves (`visibilitychange` to hidden, `pagehide`): iOS sends no blur or beforeunload.
- Close Folder on Temporary Notes asks first (its notes live only in the window), with Export Folder.
- Exports save the open notes first.
- **kit bug** (`parasol/editor/src/markdown/syntax.ts` `escapeText`): editing a paragraph backslashed `[[wiki links]]` (breaking them in Obsidian) and every `<` before a letter (`<kbd>`, `<sup>`, `<me@example.com>`). Now a `[[…]]` that reads as text is kept as typed, and `<` is escaped only before what the reader turns into markup (`u`, `span`, `mark`, `br`, `details`, `summary`, an autolink, a comment).
- Tags in front matter (`src/lib/workspace/tags.ts`): only `tags:` (else `tag:`) is read and rewritten, keeping its name (`keywords:` was taken as the tags, and could end up beside a second `tags:`); a flow list over several lines and comments in a block list are read whole; Hugo's TOML front matter gets `tags = […]`; tags with `:` or `,` are quoted; and tags written in a way it can't rewrite safely are left alone, with a message.

Left as they are (low): no warning when the browser won't promise to keep the notes' storage beyond Settings › Storage, Import reads UTF-8 only, and an attachment's Delete… is permanent (it asks, and says so).

## Paper Mode: the desk's menu and Reposition

- Right-click on the desk, outside the sheet: Reposition, Change Background…, Turn Off Paper Mode (the kit's ContextMenu, opened from code with `ContextMenu.Open`). The sheet keeps the editor's own menu. Change Background… sets the background of the note whose desk was clicked, not only the open one.
- **kit change** (`parasol/ui/src/components/paper/`): a desk picture was always cropped at its middle (`background-position: center`, and the shader's `(uv - 0.5) * cover + 0.5`), so a painting with its subject high up lost it on a wide pane. Now `paperFocus` (`paper-focus.svelte.ts`) keeps a crop point per picture (localStorage `parasol:paper-focus`); PaperDesk has a `focus` prop (default the picture's), drawn as the layers' `background-position` and by the shader as `uv * cover + offset`, offset `(1 - cover) * focus` with y flipped, so motion on and off show the same crop (checked by screenshot). `PaperReposition` is the editor, a cover's Reposition without zoom: drag, click to center, arrows, Enter/Escape. PageShell has a bindable `deskRepositioning` that lays it over the desk.

## Picture picker: View Options

- **kit change** (`parasol/ui/src/components/source-browser/`, `picture-picker/`, `source-browser/model.ts`): the picker's cards were always 4:3, so a tall painting showed only its middle and didn't look like the desk it made. Now SourceBrowser takes `views` (a `BrowseView`: an `aspect`, or `masonry`) and a bindable `view`, drawn as a View Options menu (Layout) right of the search; SourceGrid has a masonry layout (each tile at `itemAspect`, in the shortest column, held between 1:3 and 3:1, only the tiles near the view drawn, ↑↓ along a column). PicturePicker registers `PICTURE_VIEWS` (Landscape 4:3, Wide 16:9, Square, Portrait 3:4, Masonry) and keeps the pick per picker (`remember`; the desk's is `parasol:paper-picker-view`).
- **kit bug** (`source-grid.svelte`): in a dialog with a close button the search bar ran under the ✕. The bar keeps clear of a `dialog-close` in its dialog now.

## Round 12: title strip, command bar, writing timer sounds, Focus Mode's tab bar

- **Installed app's top edge** (option 1 of the title-bar gallery): with the Window Controls Overlay on, a title strip runs across the window (DesktopShell's `titleBar`) with a Search field in its middle that opens the command bar; the window's buttons sit on its ends and every pane starts under it, laid out as in a browser tab. The panes' top rows no longer stretch to the lights' row, so `window-controls.ts` lost its row marking, and the theme color is the strip's (both of Chrome's boxes sit on it). Flush draws a line under the strip. The sidebar's Search button goes while the strip shows.
- **kit change** (`parasol/ui/src/desktop/DesktopShell.svelte`): `titleBarOver="all"` (the bar over every pane, the sidebar under it; the kit's bar only ran up behind the sidebar, Finder-style), a search field in the bar from `onsearch`/`searchLabel`/`searchKeys`, and `--parasol-title-bar-end` for room at the bar's end.
- **Command bar**: a Suggested section leads (Search Notes, Go to Tab…, New Note, Change Paper Background…); Open Note… is now Search Notes (its "search notes" alias, which showed beside it, is gone). **kit change** (`CommandPalette.svelte`): a `suggested` prop, which also puts those commands first among rows that match as well, and rows found on a page (themes) now come after the commands that match as well, so "se" finds Search Notes and Settings before Sepia.
- **Go to Tab…** (⇧⌘A): a page of the open tabs, each previewed, the one in front checked; ↑↓ and ↵ switch. Next Tab and Previous Tab have keys: ⌃Tab / ⌃⇧Tab (where the browser lets them through) and ⌥⌘→ / ⌥⌘←.
- **Change Background…** is a command: the open note's desk picture (Paper Mode turns on for the note if it's off).
- **Focus Mode** hides the tab bar with the page's bar: the two slide up as one block and come back together. **kit change** (`parasol/views/src/page/focus-bars.ts`, `PageShell.svelte`): FocusBars takes a `lead` bar outside the page (PageShell's `focusLead`), lifts it out of the flow with the page's bar, counts it in the text's room, and slides it by the same distance.
- **Writing timer**: it is called the writing timer everywhere, in the app and the kit copy's docs; Settings › Timer is Settings › Writing Timer. New sounds in `public/sounds/` (credits in `public/sounds/CREDITS.md`): two public-domain recordings from Wikimedia Commons, cut, made mono and loudness-matched with ffmpeg. The start is 8 s of a clock ticking that fades out; the end fades the ticking in over 8 s into a gong at 8.0 s, since the timer starts the end sound 8 s before zero. The old private sounds were never committed.
- **Attachments**: the side pane's Info is a normal tab (an info icon, as the notes' tabs). A picture opens in the kit's lightbox, drawn in the pane (zoom, pan, its control bar), not as a click-to-zoom image. Backlinks is a property row of reference chips. **kit change** (`parasol/ui/src/lightbox/`): `inline` mode (no scrim, close button, scroll lock or zoom-from-source; sized by a ResizeObserver on its box; Escape left to the app).
- **kit bug** (`parasol/ui/assets/icons/base.json`): `lucide:music`, `video`, `hard-drive`, `shapes` and `file-x` had no width or height, so they defaulted to 16×16 and were cut off (the Kind and Size icons in Info). Added 24×24.
- **kit bug** (`source-grid.svelte`): in Masonry, a list that only just overflowed narrowed its tiles when its scroll bar came, fit again, and flipped several times a second. The list keeps the scroll bar's room (`scrollbar-gutter: stable`). Headless Chromium hides scroll bars, so `e2e/picker-scrollbar.spec.ts` runs with them shown.
- Tooltips for controls under the strip open below them, not over the strip (**kit change**, `ShellTooltipHost.svelte`).
- New Note's + in the notes list's header lines up with the cards in Gallery and Table (the list's end edge follows its layout).

## Round 13: links between notes, files dropped in, the title strip's field

- **Links between notes**: `@` and `[[` both open the editor's menu of notes (the kit's mention menu, without dates: a date chip has no Markdown here), and the note picked goes in as a chip that's saved as an Obsidian wiki link, `[[Note Name]]`. `[[Note|shown name]]` and `[[Note#Heading]]` are kept; a wiki link already in a note reads as a chip, and Obsidian's `![[embed]]` stays text. A link's target is the note's name, or its path from the top of the folder when another note has the same name (Obsidian's "shortest path when possible"), and is found back the same way, nearest the note it's in. A click on a chip opens its note; one whose note is gone shows as missing. `src/lib/editor/note-links.ts`; its Markdown rule (`wikiLinks`) is in the notes' schema and the editor's (NOTE_MARKDOWN).
- **Files dropped in**: a PDF (or any file that isn't a picture or a clip) is kept in `attachments/` beside the note, as pictures are, and put in the note as a link named after it. ⌘-click or Alt+Enter on a link to a note or an attachment opens it in Writer's tabs (the editor's `linkOpener`), so a PDF opens in the attachment view. **kit change** (`parasol/editor/src/core/services.ts`, `extensions/media/upload.ts`): `Uploads.files`: any other file is kept with its own type and inserted as a link to it.
- **kit bug** (`parasol/editor/src/extensions/media/view.ts`): a clip never read `MediaPaths.blob`, only `url`, so a clip kept as a file the app reads (`attachments/clip.mp4` in the notes folder) showed an empty player. VideoView now loads its clip and its poster through `blob` as an object URL when there is one, as PictureView does, and lets go of it when the block goes.
- **Title strip's Search field**: it was 1.04–1.2:1 off the strip (the hover tint), and its key caps were the same tint as the field, 1.0–1.1:1 (1.0 in High Contrast). Measured in all 35 themes, it now has an input's look: the page's fill and the input's edge (`--input`, 1.2–2.2:1 on the strip, 5:1 in High Contrast; `--input-hover` on hover), key caps in the active tint (1.12–1.33:1 on the field, their text 5.3–9.4:1), its label 5.2–9.4:1. **kit change** (`DesktopShell.svelte`).
- In the card layouts the strip's room under the field and the panes' top gap added up (4px above the field, 12 below): under the strip the panes start right at it, so the field has 4px above and below, as VS Code's does.
- Focus Mode: no line under the strip (the page runs up to it).
- Suggested is for where you are: Go to Tab… only with more than one tab, Change Paper Background… (renamed from Change Background…, here and on the desk's menu) only on a note in Paper Mode.
- The writing timer's gong is 4 dB quieter (about −24 LUFS), nearer the ticking.
- The sidebar shows no counts. The notes list's count is everything the list shows, attachments too, so an attachments folder no longer says 0.

## Round 14: PDFs in notes, tab drags, the PDF viewer's edges

- **A PDF in a note**: a dropped PDF now goes in as the browser's own PDF viewer, framed, with its name and Open in Tab over it. In the file it's `![Report.pdf](attachments/Report.pdf)`, the line Obsidian also shows as an embedded PDF; such a line already in a note reads as the viewer (the kit's media rule reads the line as a picture, and Writer's `prepare` turns a picture whose address is a PDF into its block). `src/lib/editor/pdf-embeds.svelte.ts`, `PdfEmbed.svelte`. **kit change** (`parasol/editor/src/core/services.ts`, `extensions/media/upload.ts`): `Uploads.fileNode(file, src, schema)`, the app's own block for a kept file that isn't a picture or a clip (null: the link, as before).
- **kit bug** (`parasol/editor/src/ui/EditorMenu.svelte`): the right-click menu's Open Link always called `window.open`, so a link to an app's own page (a note, an attachment) opened a second copy of the installed app. It now goes through PageEditor's `linkOpener` (`openInNewTab`), as ⌘-click does. The link hover card's address does the same (`LinkHoverCard.svelte`, `openAddress`).
- **kit bug** (`parasol/views/src/page/PageShell.svelte`): with `empty` in the page's place (a file's own viewer), the scroll still kept the scrollbar's room on the end and the same as padding on the start, 14px down each side of the PDF viewer. `.dv-scroll[data-empty]` drops both.
- **No page-one flash**: the browser's viewer opens a PDF at page one and then jumps to where it was left. The last four PDFs shown in a tab group stay open (hidden, never moved, so never loaded again), and a group's last attachment stays drawn, hidden, while a note shows there (`keptFile` in App.svelte).
- **kit bug** (`parasol/ui/src/components/tab-strip/doc-groups.svelte`): a tab dragged over a PDF's viewer (any iframe) lost the drag to the frame's page. While a tab is carried, `html[data-parasol-tab-drag]` turns frames' pointer events off.
- **kit change** (same file): a tab pulled down from its own bar starts at the bar's left, so the left split lit first whichever way it was headed. Under its own group's bar a strip (96px, or a quarter of the group's height if less) offers nothing until it's crossed.
- **kit change** (`parasol/ui/src/desktop/PalettePreview.svelte`): the command bar's preview text runs to the footer's divider and fades there, with no blank band between.
- **kit change** (`parasol/editor/styles/editor-doc.css`): mention chips have no side padding, so punctuation typed after one sits against it, as after a word (the kit already drops the space a picked mention leaves when punctuation follows, as Notion does).
- The writing timer's gong fades out over its last 3.4 seconds (the recording stops while it still rings).
- **setup problem**: the kit's component tests (bits-ui `.svelte` files) don't run from Writer's copy under vitest, so kit changes are tested by Playwright here and by the kit's own suite upstream.

## Round 15: PDF embed rim, Copy Link, emoji tiles, code on paper

- **A PDF in a note**: its rim is drawn over the browser's viewer (an `::after` above the frame), so it runs past the viewer's toolbar too; it was under the frame and showed only where the viewer is see-through. The space round the pages and the line under the viewer's toolbar are the browser's own viewer: a page can't reach into it, so only a viewer of Writer's own (PDF.js) could change them.
- **Deleting an attachment open in a tab** moved the list to another folder: the tab beside it came forward and was taken for a tab picked (which shows its note's folder). A tab that comes forward because one was closed for a deleted file leaves the list where it is (App.svelte).
- **Copy Link** in an attachment's menu: the clipboard gets `![name](path)` (a link for a file that isn't a picture, a clip or a PDF), and pasted into a note in the same opened folder it's linked from that note (`../attachments/…`), so the same file shows in several notes (`src/lib/editor/attachment-links.ts`).
- **kit bug** (`parasol/ui/src/components/paper/paper.css`): code blocks on paper kept a dark theme's code edge and pale syntax colors. The theme resolves `--parasol-code-edge` on the root, so the paper's `--parasol-tone-edge` never reached it; paper now sets the code edges and the light syntax colors itself.
- **kit change** (`parasol/ui/src/icon-value/value.ts`, `components/icon-picker/icon-picker.svelte`, `editable-icon.svelte`): an emoji icon can carry `background` (a hue), and `backgrounds` on IconPicker or EditableIcon shows Background (None or a hue) on the Emoji tab, for an app that draws a tile behind icons. Writer's folder and tag tiles draw it.
- The tab bar's 96px lift strip stays (Thomas tried it); it's in the kit as of 1c6b1f40.
- **setup problem**: the kit's icon-value tests need localStorage, which Writer's vitest setup doesn't give, so they run in the kit only.
- **A PDF in a note**, again: a 26px blank band between the name bar and the viewer. The editor keeps spaces as typed (`white-space: pre-wrap`), so the space Svelte leaves between the bar and the frame drew a line of its own. The block sets `white-space: normal`. (Thomas's viewer is Microsoft Edge's, which Playwright's `msedge` channel reproduces; Chrome's headless viewer looks different.)

## Round 17

- **New Note puts the caret in the title** (Bear's, Notion's): App remembers the note it just made, and NotePage focuses PageShell's title (`bind:titleEl`) once the note is drawn.
- **The note's right-click menu** gains Bookmark (Remove Bookmark when it has one), Rename (F2 too: the row's title becomes a field, as the folder list's does) and Duplicate (a copy beside it, named as Finder names one: "Name copy"; one undo step). Renaming a note that's open goes through its session, as typing its title does.

## Round 18

- **The title is bigger than a Heading 1 again** (40 and 30, Notion's): NotePage now passes PageShell's `full` (a whole page), which Writer had left out, so the title was the H1's 30. The title already used the font picked for the text (`--parasol-editor-font`).
- **The ⋯ menu**: Export Note and Print… where Save was. Save stays a command and ⌘S (habit, and it keeps the browser's own Save Page from opening) but leaves the menu: saving is automatic.
- **Print / Save as PDF** (`note.print`, the ⋯ menu): the kit's `printPage()` on the active pane's page, with the word count and reading time at the end. The browser's print dialog has Save as PDF.
- **Back and Forward between notes** (⌘[ and ⌘], `note.back`/`note.forward`): `NoteNav` keeps every note shown as a step, as a browser does, skipping notes that are gone and following renames.
- **Folder search** searches what the list shows, so with Show Subfolder Contents on it finds the subfolders' notes too (it already did; now tested).
- **Snapshots**: Save Snapshot (the History tab, with an optional name, or the command) keeps the note as it is now. Snapshot names live in the revisions folder's `snapshots.json`; snapshots are never pruned, and merge when a note's revisions merge.
- **Compare**: picking a version in the History tab opens it beside the note now, in the note's pane (`CompareView`): a red bar for the version (‹ › and a list to switch), a green one for the current version with the +/− line counts, rows paired side by side with the changed words marked, unchanged stretches folded. Restore makes the version the current text and keeps the text it replaced as a snapshot ("Before restoring 3:16 PM"), so nothing since is lost; ⌘Z takes it back too.

## Round 19

- **The title is 32 over a Heading 1's 30**, not 40: 40 dwarfed the headings under it, where Notion's title is only a little bigger. **Kit change** (patched in the copy, sent to the kit thread): `type.page-title` 2.5rem → 2rem in `parasol/tokens/tokens/semantic/type.json` (and the generated CSS), and PageShell's comment on it.
- **Emoji tiles in the notes list header**: in the installed app with the title bar overlay, the overlay's strip can be a fraction of a pixel tall, and text under a fractional edge draws a pixel off its background, so an emoji sat high on its tile. The strip's height is rounded up to a whole pixel (`src/window-controls.css`). Not reproduced headless (the tile is centered there, in Chromium and Edge alike): to confirm in the app.
- **Compare stays with its pane**: it belonged to the active pane, so Split Right (whose new pane is the active one) closed it. It now names its pane group and closes only when that pane shows another note or goes away.
- **Preview** in Compare: each half of the bar has Preview, which shows that side in the real editor under its own bar (the version read only, `NotePage`'s new `version`; the current one is the note itself, editable), with Compare to go back. The version keeps Restore and the ‹ › stepping.
- `tabs.spec` "undo in a pane": the test pressed End on a line that wraps in a narrow pane, which goes to the end of the row clicked; it clicks the line's end now.

## Round 20: speed

- **The text starts at Standard width (700)**, not the kit's page width (528): set once in this browser (`src/lib/text-width.ts`), so a width picked later, Default included, stays.
- **Speed**: every common interaction measured on the production build, before and after, on this Mac and on a 4× slower CPU with a 12 Mbps network (`perf/`, the report in `docs/speed-report.md`). A PDF's viewer starts only as it comes near the screen; the parts that load on first use (Settings, Note Info, Edit History, the icons, Paper, Plain Text Mode) load ahead once the first note has drawn; the service worker installs after that too. A first visit's Settings went from 264 to 96 ms on the slow machine.
- **File actions reread the whole workspace** (a QA pass found it): New Note, rename, move or delete, and every return to the window, listed every folder, checked each note's time by its path and rebuilt every note and folder object, so the tree and list redrew (943 ms and 1,600 storage calls for New Note in a 500-note workspace; now 118 ms and 98). A file action now reads only notes it hasn't seen; coming back reads each folder's times with its listing (`RootFS.list(path, { times })`); unchanged notes and folders keep their objects, and an unchanged list isn't set again. Typing never did this: a save updates only its own row.
- **kit change** (`parasol/ui/src/root-hold.ts`, `desktop/DesktopShell.svelte`, `components/dialog/dialog-content.svelte`, `dialog-card-content.svelte`, `desktop/CommandPalette.svelte`): dialogs leave Bits UI's body scroll lock off while a `fill="window"` shell holds the page. The lock measured and restyled the whole page on every open, for nothing.
- **kit change** (`parasol/ui/src/desktop/ListPane.svelte`, `ListRow.svelte`): two forced layouts as a list changes: ListPane read `scrollTop` from the page right after a row was added, and each ListRow measured its title as it mounted as well as in its resize observer. New Note went from 143 to 84 ms on the slow machine.
- **kit bug** (`parasol/ui/src/lightbox/index.ts`, `components/icon-picker/index.ts`): each exports the component its loader imports on demand, so the build keeps it in the main script (Vite warns). Not fixed here.
- **docs gap**: the kit's `whenFirstContent` (in `@parasolui/ui/host`) runs once the page has loaded, before an app's first content when the app has no views: on the Welcome screen here. Writer's warm-up starts from the first note's `onready` instead.

## Round 21: showing files safely, uploads, storage backends, speed

- **Showing a file never runs it** (`src/lib/files/show.ts`): every attachment, picture and clip is shown by what its bytes are, never its name, and each blob URL is typed as something the browser draws without running: an SVG cleaned with DOMPurify first, any text (HTML included) as plain text, anything else offered only as a download. Before, an `.html`, `.xhtml` or `.xml` attachment's Open in New Tab ran its scripts with the app's access to the notes. The attachment view gains a text preview (the first 256 KB) and keeps Open in New Tab only for files it can show safely. A PDF frame takes only a local PDF or an http(s) address.
- **Files dropped or pasted into a note are checked first** (`src/lib/files/take.ts`): through the kit's `cleanFile` (real type, size, SVG cleaning, a photo's location stripped). A file whose name claims a kind its bytes aren't ("photo.png" that's a web page) is turned away with an alert. Any other file is kept under a safe name.
- **Storage backends** (the two QA tasks): `RootFS` gains optional `snapshot` and `readMany`, so a backend where each call is a round trip lists a whole root in one call and reads changed notes together; `rootFrom` is an exhaustive switch; `src/lib/fs/contract.ts` holds the RootFS rules as checks; `docs/storage-backends.md` explains adding one.
- **Speed**: the icon picker and the attachment viewer's lightbox load when first wanted, taking 96 KB off the main script (first visit on the slow profile 1,106 → 1,061 ms, return visit 429 → 387 ms; the rest unchanged within noise). Typing in a 500-note workspace stays at 4 ms a key.
- **kit bug** (`parasol/ui/src/components/button/button.svelte`, `value/fit.ts`): Button drops `blob:` hrefs, so Open in New Tab with `href` did nothing; it uses `onclick` now.
- **kit change** (`parasol/ui/package.json`): `./icon-picker/picker` exports the kit's picker loader. Correction: the warning logged in round 20 as a kit bug was Writer's own static imports.
- Kit items 65–74 (a `show` module for `@parasolui/uploads`, the editor's blobs through it, keeping other files, more kinds, `safeName` renaming recordings, `./sniff` and `./svg` subpaths, an attachment viewer, server headers) are in the kit notes for the kit thread.

## Round 22: the kit's file safety

- **Kit copy up to kit PR 422** (`kit-safe-files`, 895f5d96): the kit now has what round 21 proposed (items 65–74). A three-way sync: 15 files taken, 8 added, `ui/package.json` merged, no conflicts. The copy now has no local patches: `parasol/` matches the kit byte for byte.
- **Writer uses the kit's `showFile`** (`@parasolui/uploads/show`): `src/lib/files/show.ts` is gone. The kit's version is a little better: an `.m4a` recording shows as audio rather than video, and a text preview with no line break in its first 256 KB shows that text rather than nothing.
- **Writer's uploads rule uses the kit's kinds and `others: 'keep'`**: `src/lib/files/take.ts` keeps only the rule (`NOTE_FILES`) and turns a refusal into an error. The kit's message names the kind with its article ("isn’t really a PNG file", "an MP3", "a JPEG").
- **The editor makes its object URLs through `showFile` itself**, so `pictures.ts` hands it the raw bytes rather than running `showFile` a second time.
- **Writer keeps its own attachment view**: the kit's `AttachmentViewer` does less here (no zoom viewer for pictures, no kept PDF frames, no way to learn a clip's size and length for Note Info, a generic label and icon for other files, Download and Open in New Tab under every kind). Kit item 75.
- The main script grew 2 KB (2,205 → 2,207 KB): the kit's sniffer now loads with it rather than on first use.
## Round 23: the list switches folders in one step

- **Another folder's files flashed in the list** (Thomas, from a screen recording): the notes list switched to a folder's notes at once, but its attachments were read from disk afterwards, so for a frame or two it showed the last folder's files under the new folder's notes, and its count included them. Going the other way, the files arrived a moment after the notes. `Attachments` now keeps each folder's list under that folder (the last 30 seen), and `items` is always the shown folder's: an unseen folder shows no files until they're read, and one seen before shows what it had at once, then what it has now. An e2e test records every state the list passes through.

## Round 24: Plain Text Mode settings, syntax themes, About, a wider palette

- **The command palette is 200px wider** (`--parasol-palette-width: calc(42.5rem + 200px)` in `app.css`), so a search result's folder and its preview both fit.
- **The palette's text starts in the same place on every page**: on a page (Search Notes, a gallery), the back arrow's button pushed the text 6px further right than the magnifier does. The arrow now sits where the magnifier does, 10px from the text.
- **Plain Text Mode has its own settings page** (Settings › Writing Modes › Plain Text Mode): Full width, Line numbers and Minimap. The minimap is Writer's own (`src/lib/code/minimap.ts`). Published ones (`@replit/codemirror-minimap`) assume the editor scrolls itself; here the page scrolls, so the map follows the page's scroller, stays in view as it scrolls, and a click or drag on it scrolls the page.
- **Syntax themes** (Settings › Appearance › Syntax theme): GitHub, One, Dracula, Solarized, Catppuccin, Gruvbox, Tokyo Night and Rosé Pine, each with a light and a dark version; Match App Theme (the default) keeps each theme's own colors. A theme sets the kit's six `--parasol-code-syntax-*` tokens on `<html>` as `light-dark(…)` values, so the browser picks the half that fits the app theme's color scheme with no script. It adds four more colors (type, variable, operator, tag) for code blocks. Code blocks are drawn with highlight.js classes, not CodeMirror, so nothing extra loads. Paper Mode keeps its own code colors on its sheet.
- **Settings › About**: the version, a link to the source, the license, and every bundled package, font, dictionary and picture source. `npm run notices` writes the package list for About (`src/lib/about/packages.json`) along with `THIRD-PARTY-NOTICES.md`.
- **kit bug** (`parasol/ui/src/desktop/CommandPalette.svelte`, `.parasol-palette-back`): `margin-left: -0.375rem` only. Patched in the copy to `margin-inline: -0.375rem`. Kit item 77.
- **kit change** (`parasol/editor/src/source/{MarkdownSource.svelte,source-view.ts,types.ts}`): `MarkdownSource` takes `extensions`, the app's own CodeMirror extensions, swapped in place through a compartment. Kit item 78.
- **Code Files** (a plugin, on by default; Settings › Plugins › Code Files): a code or text file in the folder (`.ts`, `.py`, `.json`, `.yaml`, `.html`, `.sh`, about 50 extensions, plus any typed under Additional file extensions) opens in the source editor with its language's colors, word wrap and line numbers (the minimap is off by default), and saves as you type. Each language pack loads the first time a file of its kind opens. What the editor protects (`src/lib/code/code-file.ts`):
  - a file with a null byte in its first 8 KB, or that isn't valid UTF-8, shows as any other file does, so a save can never write back bytes it misread;
  - a file over 1 MB opens read-only;
  - its line endings (CRLF or LF), a byte-order mark and its last line are written back as they were.
  An HTML file now opens as its text in the editor rather than as a preview (nothing in it runs either way); with Code Files off, it shows as before.
- **kit change** (`parasol/editor/src/source/{MarkdownSource.svelte,source-view.ts,types.ts}`): `MarkdownSource` takes `language`, a CodeMirror extension used in place of Markdown and its colors, so code files get the same editor, find bar and colors. Kit item 80.

## Round 25: kit PR 423, and the kit's attachment viewer

- **Kit copy up to kit PR 423** (`kit-polish-gaps`, e2942845): a three-way sync from 895f5d96, 60 files, no conflicts.
- **Writer shows attachments through the kit's `AttachmentViewer`**: the kit's viewer now does everything Writer's own view did (item 75: a picture in the inline viewer, `onfacts` for Note Info, `label` and `icon`, `actions="fallback"`, `error`, `keep` for PDF frames, and `shown` from `showFileUrl`). `src/panes/AttachmentView.svelte` drops from about 300 lines to about 60, the page bar around the kit's viewer. `Attachments.shown` caches `showFileUrl`'s result per attachment and revokes its URL.
- **kit bug** (`parasol/ui/src/components/attachment-viewer/attachment-viewer.svelte`, `.parasol-attachment-frames[data-on]`): it set `visibility: visible`, which beats an ancestor's `hidden`, so a PDF kept open in a tab group (hidden while a note shows there) drew over the note. Patched in the copy to `visibility: inherit`. Kit item 81.
- **kit change, small** (`parasol/uploads/src/kinds.ts` `formatBytes`): the viewer says "1 KB" for a 15-byte file (1024 to a KB, at least 1), while Note Info and the notes list say "15 bytes" (Finder's way, 1000 to a KB). Kit item 82.
- The tests find the viewer's parts by its classes (`.parasol-attachment-text`, `-file`, `-viewer`, `-frame`) and its buttons by name, as the kit's viewer has no test ids.

## Round 26: path bar, rename from the path bar, Plain Text Mode margins and title, a real minimap

- **The palette keeps a result's name in view**: a deeply nested note's folder path pushed its name out of the row. The path now gives way first, down to half the row, and is cut with an ellipsis; the name keeps its width.
- **kit change** (`parasol/ui/src/desktop/CommandPalette.svelte`): `.parasol-palette-label` grows and `.parasol-palette-hint` shrinks first (`flex: 0 8 auto`, `max-width: 50%`, ellipsis). Kit item 85.
- **The path bar cuts folders before the name**, as Obsidian's does. Every folder above gives way first, down to its icon and a letter or two; the name is cut only when it's longer than what's left. The old 180px cap on each crumb is gone, so a short path shows in full.
- **kit change** (`parasol/ui/src/desktop/Breadcrumbs.svelte`): crumbs above shrink (`flex: 0 1 auto`, min 40px); the last doesn't shrink and has a `max-width` of the row less the room each one above keeps (`--parasol-crumbs-above`). Kit item 86.
- **Rename from the path bar**: click (or right-click) the name at the end of the path bar to rename the note or file in place; Enter keeps it, Escape cancels. Works for notes, code files and attachments, in every mode, so it's how you rename a note with its title hidden. A code file saves first.
- **kit change** (`parasol/ui/src/desktop/Breadcrumbs.svelte`): `onrename(name)`, which makes the last crumb a button (tooltip "Rename") that turns into a text field. Kit item 87.
- **Plain Text Mode: Margins and Show title** (Settings › Plain Text Mode), as VS Code has neither: Margins off fills the pane edge to edge, Show title off hides the name over the text. Line numbers is now on by default.
- **Code files use Plain Text Mode's settings**: Line numbers, Minimap, Margins and Show title apply to code files too; the Code Files plugin's own Line numbers and Minimap settings are gone.
- **kit change** (`parasol/views/src/page/PageShell.svelte`): `titleHidden` and `margins` props. Kit item 88.
- **Line numbers** sit 1.75 characters from the text, right-aligned with tabular digits, with room for four digits.
- **The minimap draws the real text**, in the editor's syntax colors, for any text file (it was Markdown only, as it read the Markdown tree's headings). It draws only the slice in view, each character 1px wide and each line 2px tall, from the editor's own syntax tree, and redraws only when that slice moves, so a long file costs the same as a short one. A file taller than the map scrolls the map with the page, as VS Code's does. Click to jump, drag to scroll.
- **Setting descriptions wrap before the control**, as Notion's do: a long description no longer runs under the switch or button.
- **kit change** (`parasol/ui/src/desktop/SettingRow.svelte`, `setting-keys.ts`): an inner `.parasol-setting-grid`; the row is a size container, and from 28rem the control sits in its own column beside the label and description. Kit item 89.
- **About** shows Writer's keycap logo, and Built With is a kit list view grouped by type (Packages, Themes, Fonts, Media), with a link for each: each Paper Mode painting links to its museum or Commons page.
- **kit bug, data** (`parasol/ui/src/components/paper/backgrounds.svelte.ts`): "Carl Olynch" is Carl O'Lynch of Town, and two paintings have no artist (Coastal Scene with Criccieth Castle is William Joseph King; Landscape with Sunset is a Prang print after Louis Douzette). Kit item 90.
- **The minimap jumped as the page scrolled** (Thomas): it was moved to the top of the page's view by script after each scroll event, a frame after the browser had painted the scroll. It's `position: sticky` now (first in the editor's column, the text moved up beside it), so the browser holds it in place as it scrolls and it stops at the editor's end.
- **About's Built With list**: no view settings (`viewSettings={false}`), only search; it's a fixed list.
- **kit bug** (`parasol/views/src/list/List.svelte`, `.dv-list`): `overscroll-behavior: none` on a list that grows to its rows (nothing of its own to scroll) still ends the wheel there, so a wheel over a row of About's list scrolled nothing. Worked around in `AboutSettings.svelte` (`overscroll-behavior: auto` on its list). Kit item 94.

## Round 27: kit main (PR 423 merged)

- **Kit copy up to kit main** (230898fb, PR 423's squash merge; its packages match the PR head c7286ceb): a three-way sync from e2942845, 29 files. 24 taken as they are; 5 merged, all where Writer had patched the same lines. Writer's patches 77, 78, 80, 81 and 82 are now the kit's own, so their files match the kit again (`editor/src/source/*`, `attachment-viewer.svelte`, `kinds.ts`); `CommandPalette.svelte` keeps only item 85.
- How the kit's versions differ from Writer's patches, and what that means here:
  - `MarkdownSource`'s `extensions` and `language` are typed `Extension`, and `language` can change without a new editor. Writer passes the same values; nothing changed in Writer.
  - `formatBytes` counts 1,000 to a KB, as Finder does ("15 bytes", "24 KB"), so the file viewer's size now agrees with Note Info and the notes list. The kit's upload limits are decimal too (2 GB is 2,000,000,000 bytes); Writer sets none of its own, and its 1 MB read-only limit for code files was already 1,000,000 bytes.
- Local patches still in the copy: items 83 (SidebarSection `actions`), 85–89 (palette, path bar, settings row, PageShell), 91 and 92 (sidebar resize gap, a row's open menu). The kit is taking 83–90 in its round 5.

## Round 29: the notes list's button, the one-hue themes, the Teleprompter's toolbar

- **A hidden notes list opens again for a pick in the sidebar.** All Notes, Bookmarks, a tag, or a folder (when folders have a list) open the list if it was hidden, from the sidebar or the palette, so a click never seems to do nothing. With Show Notes, a folder opened in the tree has no list, so the list's button (and Show or Hide Notes List) goes away there and comes back with All Notes, Bookmarks and tags.
- **kit bug: gray in the one-hue themes** (item 103). Hacker and Terminal Amber tint their option colors, but the hue scale's gray stays gray, so every uncolored icon tile (All Notes, Bookmarks, folders, tags, the list's header) came out gray. Patched in the copy's `tokens/generated/themes/hacker.css` and `terminalAmber.css`: gray takes the theme's hue.
- **kit bug: the inactive window grays the one-hue themes** (item 104). DesktopShell's `[data-inactive]` puts `grayscale(1)` on the sidebar's icons; in Hacker and Terminal Amber that dropped every icon to gray while another window had focus. Patched in the copy's `DesktopShell.svelte`: those themes only fade.
- **kit bug: overlays over the title strip drag the window** (item 105). With the Window Controls Overlay on, the title strip is a drag region, and the Teleprompter's toolbar sits over it: a click where nothing of the strip's own was under it dragged the window instead, so the icons' middles didn't click. Writer's `window-controls.css` makes the Teleprompter, dialogs, menus and lists no-drag.

## Round 30: kit main (PR 424 merged)

- **Kit copy up to kit main** (18b5e6a5, PR 424's squash merge, the kit's round 5): a three-way sync from 230898fb, 106 files (95 changed, 11 new: `bar-edges.ts`, `PageTitleField.svelte` and their tests, TreeList's tests). 12 conflicted, every one where Writer had patched the same lines with something the kit has now taken; the kit's version won in each. Every file of the copy now matches kit main: no local patches left (items 83–92, 94, the windowed tree 95–102, and 103–105 are the kit's own).
- What changed in Writer for it:
  - FolderNav drops `flat:` from its `sidebarTree` options: TreeList hands sidebarTree its rows itself.
  - The two workarounds in Writer's own CSS go: About's credits list no longer sets `overscroll-behavior` (the kit's list stops the wheel only while it scrolls, `markScrolls`), and `window-controls.css` no longer sets no-drag on overlays (the kit's `app.css` does, for every layer it portals and the Teleprompter).
  - `setting-keys.ts` had kept Writer's old SettingRow grid selector after item 89's patch; it's the kit's again.
- Behavior from the kit to know: in the folder tree, Home and End now go to the sidebar's first and last row (as nested rows do), not the tree's; Page Up and Page Down scroll.

## Round 31: an Obsidian vault's pictures and videos

- **Obsidian's picture embeds show their picture.** `![[Pasted image 20240203081755.png]]` reads as the picture, and `See ![[a.png]] here` as an inline one, written back exactly as they were (`lib/editor/obsidian-embeds.ts`). After a `|`, `300` or `300x200` is the width in pixels; other text is the alt text. An embed of a note or a PDF stays text for now.
- **Files are found the way Obsidian finds them** (`lib/editor/find-file.ts`). Obsidian writes a file's name alone when no other file has it ("shortest path when possible"), so a note in `Dailies/` names `Images/Pasted image….png` by its name. Writer looks for a path from the top of the folder, then from the note's folder, then the name anywhere, nearest the note first, then the shortest path. A folder's file list is read once and kept for 10 seconds, and read again when a name isn't found. An ordinary `![](path)` whose file isn't there is looked for by name the same way.
- **kit change: a video page written as a picture plays** (item 106). `![](https://www.youtube.com/embed/…)`, as Obsidian embeds one, read as a broken picture: the kit only played `![video](…)`. Patched in the copy's `editor/src/extensions/media/markdown.ts` and `schema.ts`: any picture whose address is a video page (and not a picture file) is the player, and the embed keeps its alt text (`alt`, default `video`), so it's written back as it was.
- **kit change: a node writer can leave nodes to the one before it** (item 107). Writer writes `image` and `inline_image` only for its embeds; every other picture is the kit's. `MarkdownNodeWriter` gets a third argument, `before` (the earlier extension's writer for that node); patched in the copy's `editor/src/markdown/rules.ts` and `core/markdown.ts`.
- **setup problem:** the kit's editor tests don't run in Writer's copy (no DOM library, and bits-ui's `.svelte` files fail to load in Node), so items 106 and 107 were tested through Writer's note schema (`obsidian-embeds.test.ts`) and in the app (`note-links.spec.ts`), not by the kit's own tests.

## Round 32: room to breathe, and bars on pictures and videos

- **More space between sections.** Linear's settings (on Mobbin) put about 40px between sections and about 16px above a sidebar group's label; Writer had 24 and 8.
  - **kit change** (item 108): SettingsDialog's column sets `--parasol-settings-section-gap` (space-10). The Writing and Appearance pages and Writer's own pages (`Settings.svelte`, `AboutSettings.svelte`) use it.
  - **kit change** (item 109): a SidebarSection's heading gets space-4 above it (was space-2).
- **Editor spacing** (**kit change**, item 110, `editor-doc.css`):
  - a paragraph under a heading starts 10px below it (was 6);
  - quotes have 20px above and below;
  - pictures have 24px;
  - videos and other embeds have 20px plus their 4px rim.
  - None of these adds space at the top of the page or of a toggle or callout.
- **A picture's bar** (**kit change**, items 111–113): Caption, Expand (the lightbox), Add link, Copy image and Download. Its ⋯ menu lists those too (ActionBar's new `menuAll`, as Notion's picture menu does), then Alt text, Open link, Duplicate and Delete.
  - A link is kept as Markdown's own linked picture, `[![alt](src)](href)`, alone on its line. The notes list shows its alt text.
- **A video's bar** (**kit change**, item 114): Caption and Open in YouTube (or "Open original"). Its ⋯ menu has the same two, then Copy link, Duplicate and Delete.
  - The caption is the video's title, `![video](href "caption")`.
  - Typing it keeps the player loaded: the embed's view updates in place.
- **Delete moves the picture's file to the Trash** (**kit change**, item 115; Thomas's call).
  - The bar's ⋯ Delete and right-click Delete take the picture out of the note and move its file to Writer's Trash, with Undo in the toast. Restore is in the Trash.
  - Backspace or Delete on a selected picture only takes it out of the note.
  - A web picture is only taken out of the note.
  - The Trash now holds files as well as notes and folders (`what: 'file'`).
- Writer turns the bars on with PageEditor's `pictureBar`.
- Tests:
  - `e2e/media-bars.spec.ts`: the bars, linking, copying, Delete into the Trash and back, Backspace keeping the file, a video's caption and Copy link;
  - `media-markdown.test.ts`: the Markdown round trips.
- **setup problem:** as in round 31, the kit's own editor tests can't run in the copy, so the kit should run `picture-bar.test.ts`, `picture-view.test.ts`, `embed-view.test.ts` and `action-bar.test.ts` when it takes these.

## Round 33: an Obsidian note's lines are its paragraphs

A note written in Obsidian read as one wall of text. Obsidian's Strict line breaks setting is off unless someone turns it on, so Obsidian shows each line break as a new line and its notes are written with one line break between paragraphs. Markdown reads those lines as one paragraph joined by spaces, which is how Writer showed them.

- **Each line is its own paragraph, in an Obsidian vault.** `lib/markdown/line-breaks.ts` looks for the nearest folder above the note that has `.obsidian/` and reads its `app.json`. Unless `strictLineBreaks` is `true`, the note reads with `lineBreaks: 'paragraph'`. Notes in any other folder read as before.
  - **kit change** (item 116): `fromMarkdown(text, schema, { lineBreaks: 'paragraph' })` (and `markdownToNodes`) end a paragraph at each line break. Lists, quotes, code, tables and math read as before.
- **What Obsidian sees doesn't change.** `note-file.ts` writes an unedited line back as it was, and an edited one keeps the line breaks or blank lines it had on either side. A paragraph added in Writer gets one line break before it when it sits next to another paragraph, as Obsidian writes it; any other block gets a blank line.
  - Opening and saving with no edit still gives the same bytes; `obsidian-lines.test.ts` checks that on a scene written in Obsidian, plus an edited line, a new line, a removed line, a new note and the vault detection.
- Known edge: a line ending in two spaces or `\` (a Markdown line break) is already its own paragraph in this mode, so the break isn't shown; it's written back unchanged.
- The kit has no setext headings (`Title` over `===`), in either mode; Obsidian shows one. That's unchanged here.

## Round 34: an Obsidian vault, safe to use

Before Writer goes to Obsidian users: what does it change in a vault they open?

- **Opening changes nothing.** A headless pass opened 20 notes full of Obsidian's syntax in a vault (callouts, tasks with `[/]` and `[-]`, tab-indented lists, embeds, block refs, front matter, comments, highlights, math, dataview and mermaid blocks, footnotes, HTML, CRLF, a BOM, no final newline), in the editor and in Plain Text Mode with Note Info open. Every file kept its bytes and no file was added. Writer writes a note only after an edit; its own files (`.parasol/`) appear only after a save, a delete or a new note.
- **An edit changes only what was edited** (`note-file.ts` `patched`). Before, an edited block was written in the kit's style, and in a block that only reads right with the lines around it (a tab-indented list row), everything to the end of the note was too: ticking one box turned `[/]` into `\[/\]`, tabs into spaces, `*` and `+` bullets into `-` and `1)` into `1.`. Now:
  - the change is found between the kit's Markdown for the block before and after the edit, and spliced into the source where the two line up, a word wider at a time if it must be; a splice is used only when it reads back as the kit's own Markdown does;
  - a table, list or quote is spliced line by line: lines the kit only re-spaced (a table's padding) keep the source's, and rows added with Enter are indented as the source indents (tabs);
  - a chunk that reads into nothing on its own (a closing `</details>`) goes with the unit before it, so it's kept; before, any edit dropped it;
  - a chunk that only reads right with the one before (a tab-indented row) joins it, rather than making the rest of the note one unit.
  - New paragraphs, quote lines and list rows in an Obsidian note are written without blank lines between them where they read the same without, as Obsidian writes them.
  - `obsidian-edits.test.ts` types at the end of every line, presses Enter and Backspace in every block, bolds, deletes each block and ticks each box in 16 such notes, and checks only the touched lines change. The known exceptions: `_em_Q` is written `*em*Q` (that word only: Markdown can't write it with underscores), and joining a row that goes on under a line break writes the break as `\`.
- **A list row's next line reads as a line break** in an Obsidian note (**kit change**, item 117): `- item` then `more` on the next line is one row in Markdown, which Obsidian shows on two lines; Writer joined them with a space.
- Still to do:
  - renaming a note doesn't update `[[links]]` to it in other notes, as Obsidian does;
  - Obsidian's callouts beyond GitHub's five kinds, a title after `[!note]`, and folding (`-`, `+`) read as quotes (**kit change** to come: they're kept as written, but don't show as callouts);
  - HTML blocks show as text; setext headings don't read as headings.

## Round 35: kit copy up to kit main (5328b86d, PR 425, the kit's round 6)

- A three-way sync from 18b5e6a5: 54 files taken as the kit has them (items 106–115 are the kit's own now, in its form), and two merged with no conflicts. `editor/src/markdown/read.ts` and `markdown/index.ts` keep items 116–117 (the Obsidian line reading), which the kit is building as round 7. Every other file matches kit main.
- What the kit does differently from Writer's patches:
  - a video has no caption until one is typed, and its card title comes from `alt`;
  - Delete leaves the file when another picture on the page uses it;
  - Copy image, Download and the lightbox read the picture's bytes through `readPicture`.
  - Writer had nothing that depended on the old behavior.
- **setup problem** (as before): the kit's DOM tests (`extensions/media`) can't run in the copy; its Markdown tests do (86 passed).

## Round 36: links follow a renamed or moved note

- **What changes:** renaming or moving a note, a folder or a file (from the notes list, the title, the path bar, the folder tree or a drag) now updates the links that pointed at it in every note of that folder, as Obsidian does. `[[Note]]`, `[[Note#Heading|Name]]`, `![[picture.png]]` and Markdown links (`[x](Folder/Note.md)`, `![](attachments/a%20b.png)`) are all followed. A note that moves keeps its own relative links working (its pictures in `attachments/`).
- **What stays:**
  - a link is rewritten only if it found its file before the move and wouldn't after, so a link by name or by the end of a path that still resolves stays as written;
  - broken links, web links and anything in code are left alone;
  - a rewritten wiki link keeps its heading and shown name, and is written as a name when that's unique, else as a path, as Obsidian's "shortest path when possible" does;
  - a Markdown link stays relative (or from the top) and encoded as it was.
- **Undo:**
  - one Undo puts back the name and the links, in notes no one has changed since; redo writes them again;
  - the rename's toast says "Updated links in N notes".
- **Saving:**
  - open notes save their typing before links change;
  - an open note whose links changed reads its file again (`NoteSession.checkAfterHold`, which waits for the renamed note's hold to end; a held session is skipped when saving, since its save would wait on the hold);
  - the trash and other hidden folders aren't followed.
- Files: `src/lib/workspace/relink.ts` (+ test), `workspace.svelte.ts` (move, undo, redo; `FileStep` move has `links`), `note-session.svelte.ts`, `App.svelte`, `e2e/rename-links.spec.ts`.

## Round 37 (spike/vaults): workspaces and the switcher

- **What it is:** a workspace is one kind of vault, with its own folders, notes and tabs. A Markdown workspace works as a VS Code workspace does: several folders side by side (this browser's storage, folders on disk), no sync. A database workspace (SQLite in this browser, synced after sign-in) is planned; its card says Coming Soon.
- **The switcher:**
  - at the very bottom of the sidebar, under Trash and Theme: the workspace's initial and name, with Settings as an icon button on its right (in a rail, Settings sits above the initial);
  - in the Flush layout a divider crosses the whole sidebar above it (Float, Inset and Islands have no edge-to-edge line);
  - its menu opens upward with the workspaces (radio rows), then New Workspace…, Rename Workspace… and Remove Workspace… (off when there's only one);
  - the command palette has the same, and Switch to <name> for each other workspace.
- **New Workspace:** a name, and a card for each kind (Markdown Files, Database). Create switches to it; an empty workspace opens on the first screen with its name and the switcher in the corner, so there's a way back.
- **Storage:**
  - the list lives in localStorage (`parasol-writer:workspaces`); the first workspace, My Notes (`default`), keeps every key from before workspaces, so nothing moves for anyone upgrading;
  - each saved folder carries its workspace (`SavedRoot.workspace`); a new workspace's notes in this browser go to their own OPFS folder (`Notes-<id>`, root id `private-<id>`);
  - tabs are kept per workspace (`workspaceKey`);
  - switching saves the open notes and reloads the window into the other workspace.
- **Remove Workspace** takes it off the list and forgets its folders here; their notes stay where they are.
- **Kit candidate:** a workspace switcher for the Sidebar's footer (initial, name, a menu that opens upward, a divider in Flush). Writer builds it from Button and DropdownMenu.
- Files: `src/lib/workspace/workspaces.svelte.ts` (+ test), `src/panes/WorkspaceSwitcher.svelte`, `src/panes/WorkspaceDialog.svelte`, `roots.ts`, `tabs.svelte.ts`, `handles-db.ts`, `Welcome.svelte`, `App.svelte`, `e2e/workspaces.spec.ts`.

## Round 38 (spike/vaults): the database vault

- **What it is:** New Workspace's Database card now works. A database workspace keeps all its notes, folders and files in one SQLite database in this browser. There's no account and no sign-in; sync comes later.
- **How:**
  - SQLite (`@sqlite.org/sqlite-wasm`) runs in a worker (`src/lib/fs/sqlite-worker.ts`) on its `opfs-sahpool` file system, which needs no special server headers (Cloudflare Pages serves it as it is);
  - each database workspace has its own file (`vault-<workspace id>.sqlite3`);
  - the vault is a `RootFS` (`sqlite-fs.ts`, over `sqlite-store.ts`) with the batch calls (`snapshot`, `readMany`), so everything a folder does works on it as it is: folders, links and their updates, the trash, undo, export to Markdown;
  - the engine (909 KB wasm, 417 KB gzipped) loads only for a database workspace.
- **Schema (v1):**
  - `entries`: one row per note, folder or file, by path, with an id that stays the same through renames and moves (what sync will key on), its Markdown text or bytes, size, created and modified times;
  - `meta`: the vault's own id, its schema version and when it was made.
  - Notes stay Markdown text, so a vault exports to plain files with nothing lost.
- **In the app:**
  - a database workspace opens straight into its vault, with a first note; Open Folder and Keep Notes in This Browser are off there, and its root has no Close Folder;
  - Settings' Storage section covers it (the browser is asked to keep it);
  - only one tab can have a vault open (the pool holds its files): a second tab says "This workspace is open in another tab", with the switcher to go elsewhere.
- **Tests:** the RootFS contract runs against the SQLite store in Node, with tests for ids kept through moves, look-alike folder names and moving a folder into itself; e2e makes a database workspace, types, reloads, and checks a second tab is refused.
- **Snags:** sqlite-wasm's package also brings its deprecated `sqlite3-worker1` (222 KB) into the build, unused; the service worker caches it. **setup problem**, small.
- Files: `src/lib/fs/sqlite-store.ts` (+ test), `sqlite-fs.ts`, `sqlite-worker.ts`, `sqlite-vault.ts`, `roots.ts`, `workspace.svelte.ts` (`Root.kind` `database`), `icons.svelte.ts`, `FolderNav.svelte`, `Settings.svelte`, `WorkspaceDialog.svelte`, `WorkspaceSwitcher.svelte`, `App.svelte`, `vite.config.ts`, `e2e/workspaces.spec.ts`.

## Round 39 (spike/vaults): every tab has the database vault

- **What changes:** a database workspace opens in any number of tabs. Round 38 let one tab at a time have it; a second said "open in another tab".
- **Why it was one:** SQLite's storage here (`opfs-sahpool`) holds its files open, and the browser lets one handle have a file at a time, across every tab of the site.
- **How (`src/lib/fs/sqlite-vault.ts`):**
  - one tab, the main tab, runs the database in its worker; the main tab is whichever holds the vault's Web Lock (`navigator.locks`, named for the vault's file);
  - every other tab sends its reads and writes to it on a `BroadcastChannel` named for the vault, and gets the answers back by its tab id and a number;
  - every tab asks for the lock as it opens the vault; the rest wait in line, and when the main tab closes the next gets the lock, opens the database (trying again for a moment while the last tab's worker lets go of the files) and says so; calls that were waiting go to it;
  - after a call that changes the vault (write, rename, remove, a new folder), the other tabs are told and read it again, as when the window comes back after a change in another app (`onVaultChange` in roots.ts, the rescan in App.svelte);
  - nothing in the vault changed: `SqliteFS` already talked to the database only by message, so a tab that isn't the main one just sends them elsewhere.
- **Edges:** a call the old main tab did but hadn't answered when it closed is done again by the next (a write writes the same text again; a rename finds its target already there and fails). The lock line means sync, later, has one tab per vault to talk to the server.
- **Tests:** e2e opens a second tab, types in it and sees it in the first, closes the first, and the second goes on saving.
- Files: `sqlite-vault.ts`, `sqlite-worker.ts`, `roots.ts`, `App.svelte`, `e2e/workspaces.spec.ts`.

## Round 40 (spike/vaults): backup and restore for database workspaces

- **Download Backup** (workspace menu, command palette; database workspaces only) saves the vault as one `.parasol` file named for the workspace and the day ("Journal 2026-12-17.parasol"). Inside it is the SQLite database as it is (the pool's `exportFile`), so any SQLite tool can open it. A touch screen gets the share sheet.
- **Restore from Backup…** picks a `.parasol` file and adds it as a new database workspace, named for the file, never over an existing one. The copy gets a vault id of its own (`restored-from` keeps the old one), so sync later won't take it for the original. A file that isn't a vault, or one from a newer schema, is refused and nothing is added.
- **Opening a `.parasol` file** from the Finder or Explorer (the installed app's `file_handlers`) restores it the same way.
- **Each vault has its own storage folder** (`.parasol-vaults/vault-<id>/`, its own `opfs-sahpool` pool). With one pool for every vault, a tab running one database workspace held the files of all of them, so a second tab couldn't open a *different* database workspace. Vaults made earlier in the spike (in the shared pool) aren't found any more: fine for a spike, never shipped.
- **Removing a database workspace** deletes its folder. Before, its notes stayed in storage where nothing could reach them. The confirm says so and has a Download Backup button.
- Snag: the worker passed `pool.exportFile` around unbound, and it uses a private field (`this.#p`), so it threw. Called through the pool now.
- Files: `sqlite-worker.ts`, `sqlite-vault.ts`, `roots.ts`, `App.svelte`, `WorkspaceSwitcher.svelte`, `public/manifest.webmanifest`, `e2e/workspaces.spec.ts`.

## Round 41 (spike/vaults): Block Tree, the third workspace kind (slice 1)

- **Three kinds in New Workspace**, named as Thomas asked: **Markdown Files**, **Notes** (the database workspace: Markdown notes in folders, in this browser) and **Block Tree** (pages inside pages, made of blocks, as Notion's). The dialog is `lg` so the three cards sit side by side; under 760px they stack.
- **A Block Tree's sidebar is its page tree**: the kit's nested `SidebarItem` rows with their own `add` (+, Add a Page Inside) and `empty` ("No pages inside"), a ⋯ and right-click menu (Open, Add a Page Inside, Rename, Duplicate, Move to Trash) and Add a Page at the end. No folders, notes list or tags.
- **The page** is the kit's `PageShell` and `PageEditor`, as the catalog's wiki demo: icon, cover and title in place, the path as the kit's `Breadcrumbs`, and the tree as the editor's pages service, so `/page` makes a page inside the open one, its page block shows the child's title and icon, and deleting or moving the block changes the tree. `@` finds pages (`setMentionSource`).
- **Storage**: the same SQLite vault as Notes, with a second store (`src/lib/blocks/page-store.ts`): a `pages` table (tree fields, plus icon and cover as JSON, plus the page's editor JSON) and a `blocks` table (each block's id, type and text, from the kit's block ids) for search and, later, links to blocks. The worker opens whichever store the vault is (`meta.kind`); a `.parasol` backup restores as the kind it is. Tree changes are written as they happen; a page's text a moment after typing stops.
- **Search Pages** (⌘P) finds titles from the tree and text from the `blocks` table, with the match in the preview. **Trash** is the pages' own (Restore, Delete Forever, Empty Trash); Move to Trash has Undo in its toast.
- **Not in slice 1**: tabs and split panes for pages. Notes' commands (New Note, Search Notes…) are switched off in a Block Tree and the pages' own take their keys.
- Files: `src/lib/blocks/{page-store.ts,block-tree.svelte.ts,first-pages.ts}`, `src/panes/blocks/{PageTree,PageTreeRow,BlockPage,PageTrash}.svelte`, `sqlite-worker.ts`, `sqlite-vault.ts`, `roots.ts`, `workspaces.svelte.ts`, `WorkspaceDialog.svelte`, `App.svelte`, `e2e/block-tree.spec.ts`.

## Round 42 (spike/vaults): drag pages in a Block Tree's sidebar

- **Pages drag in the sidebar**, with the kit's `sidebarTree` (as its TreeList example): onto a page's middle goes inside it (the row ringed, then opened), onto its top or bottom edge goes before or after it (a drop line). A closed page held over opens. A page never drops into itself or a page inside it. ↑ ↓ Home End walk the rows. The move is written to the vault at once, and the parents' page blocks follow (the pages service).
- Wiring: `data-tree-node` on each row, `sidebarTree({ drop, open })` on a wrapper around the section (not inside its `<ul>`), and `blockTree.move(id, to, zone)` turning the zone into the tree's `move`.
- Snag (test only): the Trash dialog's close animation still covered the sidebar when the test began dragging, so the first drag missed. The test waits for the dialog to be gone.
- Files: `PageTree.svelte`, `PageTreeRow.svelte`, `block-tree.svelte.ts`, `e2e/block-tree.spec.ts`.

## Round 43 (spike/vaults): Export to Markdown for a Block Tree

- **Export as Markdown** (a page's ⋯ menu and its sidebar menu; Export Page and Export All Pages in the command bar): each page becomes a `.md` file named for its title, and the pages inside it go in a folder of the same name beside it (`Welcome.md`, `Welcome/Recipes.md`), as Notion's Markdown export. A lone page downloads as its `.md`; more come as a `.zip` named for the page or the workspace. Trashed pages are left out.
- The text is the kit's own Markdown writer (`writeMarkdown`) with the page editor's schema (`pageSchemaWith({ footnotes: true })`, as BlockPage's editor). Page blocks (`[Title](page:<id>)`) and `@` page mentions become relative links to the pages' files, so the export opens as linked notes in Obsidian. A page's emoji icon goes in front matter (`icon:`). Siblings with the same name get " 2". Covers and pictures came in Round 44.
- Files: `src/lib/blocks/export-pages.ts` (+ unit tests), `block-tree.svelte.ts`, `BlockPage.svelte`, `PageTree.svelte`, `App.svelte`, `transfer.ts` (its toast helper exported), `e2e/block-tree.spec.ts`.
- Full suite: 190 passed, 1 failed: `folder-tree.spec.ts:152` (a Markdown Files tree of thousands of files), which then passed 6 of 7 alone. A flaky test, not from this change.

## Round 44 (spike/vaults): pictures and covers in the export; the page block's grip

- **Export as Markdown saves pictures, clips and covers as files** in each page's folder (`Trip/cover.jpg`, `Trip/picture 1.png`), as Notion's export, and the Markdown links to them. The cover also goes in front matter (`cover:`) and as a picture at the top; a picture icon goes in front matter (`icon:`). `data:` addresses are read in place; web addresses are fetched, and one that can't be (a site that refuses, after 20 seconds) keeps its address. The same picture used twice is saved once. A page with pictures exports as a `.zip`.
- **kit bug**: an uploaded cover or picture icon was kept as a `blob:` link, gone after a reload (the picture and icon pickers' fallback with no `onupload`). BlockPage now passes `oncoverupload`/`oniconupload` and keeps a `data:` URL, as the editor keeps its pictures. Shared notes item 120.
- **kit bug**: a page block's grip was 6px further from it than every other block's (the block's negative margin for its hover background). Patched in `parasol/editor/src/extensions/block-handles/handles.ts`: the grip adds back a negative left margin. Both now end at the same x. Shared notes item 119.
- **setup problem**: the kit's own block-handles tests can't run in Writer's copy (no DOM environment), so the patch is checked in the browser and by Writer's e2e, not by them.

## Round 45 (spike/vaults): the Welcome page holds the Block Tree's to-do list

- A new Block Tree's Welcome page ends with **Still to build**, a to-do list in four groups (Pages, Databases, Links, Keeping and sharing). What's built is checked: pages inside pages, search, trash, Export to Markdown, columns. Next up: side and center peek (⌥-click a page link for side peek), tabs, databases and their views, backlinks, page history, import, sync. The kit already has center and side peek (`views/src/page/CenterPeek.svelte`), the database block (`editor/src/extensions/database`) and the table, board, list, gallery and calendar views, so most of these are wiring them up.
- Only new workspaces get it: the first pages are planted once.

## Round 46 (spike/vaults): side peek and center peek

- **⌥-click (Alt-click) a page link or a page's `@` chip** opens it in a peek, as Notion's: beside the open page in the kit's `DockPane` (side peek, resizable, its width kept), or over it in the kit's `Dialog` (center peek, sized as the kit's row-page CenterPeek). A plain click still opens the page. The peek's bar: Close (side; Esc when focus isn't in the text or title, as the kit's row pages), Open as full page, and a switch to the other peek, which ⌥-click then uses (kept for every workspace). Its path goes up within the peek. A peeked page moved to the Trash closes the peek.
- `BlockPage` takes `id` and `as` (`page`, `side`, `center`); `PagePeek.svelte` holds the pane and the dialog. Only the main page sets the `@` source.
- **kit gap**: the editor's pages service is told only which page to open (`open(id, { newTab })`), not whether ⌥ was held, and the page block doesn't pass on every click (one it takes to focus itself or select the block). Writer takes a ⌥-click on `.pm-doc [data-page]` and `[data-mention^="page:"]` itself, in a capture listener. Suggested: `how.peek` (⌥) next to `how.newTab`. Shared notes item 121.
- Thomas added two items under Columns in his Wiki: Enter at the end of a list item continues the list, and the full-width editor's padding.

## Round 47 (spike/vaults): tabs and splits for a Block Tree; full-width padding

- **Tabs and split view for pages**, with the kit's `ContentTabs` and `DocGroups`, as the Markdown Files workspace has them. ⌘-click (Ctrl-click) a page in the sidebar, a page block or a page's `@` chip opens it in a new tab; a middle-click opens it in a tab behind; the sidebar's page menu has Open in New Tab, and a peek's ⋯ menu does too. **New Tab** (⌘T where the browser lets it through, the tab bar's +, or the command bar) opens the workspace's first page. The tab bar shows from the second tab or a split; the Tabs commands (Close Tab, Reopen Closed Tab, Next Tab, Go to Tab…, Split Right, Split Down) act on the pages. Tabs and splits are kept per workspace through a reload.
- A page open in two places (a split, a peek) is kept in step: each editor names itself in `setDoc`, and the others showing that page load it again.
- Peeks stay as they were, beside every split (side peek) or over them (center peek); "Open as full page" opens the page in the active tab.
- `blockTree.current` is now the active tab's page. Moving a page to the Trash closes its tabs; with none left, its parent opens.
- **kit change**: full width (`columnVars('full')`, `ui/src/components/writing/text.ts`) also sets `--dv-column-pad` to 48–64px (`clamp(var(--parasol-space-12), 7cqi, var(--parasol-space-16))`), not a normal page's 10% of the pane (up to 96px). That leaves room for the block grip and the table of contents and no more. Shared notes item 122.
- Not done: Enter at the end of a bullet, numbered or to-do item already continues the list (checked in a new page and in the Wiki), so Thomas's case needs more detail. Typing lag: 38 keys one at a time showed no long tasks, no extra DOM changes and no remount of the editor; not reproduced yet.
- Full suite: 190 passed, 1 failed: `history.spec.ts:89` (Markdown history), which then passed 21 of 21 alone.

## Round 48 (spike/vaults): the grip on the first line; navigation in the current tab; the Flush sidebar line

- **kit bug**: a block's grip could sit 8px off its first line, or near the middle of a wrapped row, after Tab, Shift+Tab or a change of block kind. The grip was measured in the editor's update, before the gaps between blocks (`core/gaps.ts`, `pm-after-row`) were set, and the row then moved. Patched in `parasol/editor/src/extensions/block-handles/handles.ts`: `update` places the grip again on the next frame. A new e2e test checks the grip through two indents and two outdents of a wrapped row, and fails without the patch. Shared notes item 123.
- **Navigation changes the current tab**, as a browser does: a page open in another tab opens here too, so a page can be open in two tabs. ⌘-click and New Tab open a new tab even for a page that's open already. ContentTabs' `show` and `openNew` go to a tab that has the page instead (as an editor's tabs do), so Writer calls `layout.open` directly.
- **kit bug**: with Flush and the sidebar tone Window, the sidebar had no line beside the main area. `ui/styles/look.css`'s Window rule cleared the sidebar's `box-shadow` in every layout, but only a card layout (Floating, Inset) has a gap to stand in for it. Patched in Writer's copy: the line goes only with `[data-parasol-layout]`. Shared notes item 124.
- Thomas: the typing lag is the Claude desktop browser only (fine in Edge), and Enter in lists works.

## Round 49 (spike/vaults): peek per split, Recents and Favorites, the side pane, Paper Mode, databases

- **Side peek belongs to its tab group**: each split has its own peek, docked inside its pane (`PageGroup.svelte`, `blockTree.peeks`). A group narrower than 780px shows it as a center peek. The side pane and the page commands act on the peeked page while it has focus (`blockTree.active`).
- **Back and Forward** per tab (⌘[ and ⌘]), **Recents** and **Favorites** in the sidebar (rows open, with + and ⋯, as under Pages) and as command bar lists with a preview, **Move to…** as a command bar picker.
- **The side pane is back** for a Block Tree, with Page Info (where the page is, created, last edited, words, characters, reading time, pages inside) and the Writing Timer. The vault now reads each page's created and modified times.
- **Paper Mode, Focus Mode and Hemingway Mode** work on Block Tree pages; a peek stays plain. Change Paper Background has the paintings, as for notes.
- **Settings › Appearance › Covers**: Full width, or Inset (rounded corners and a margin; over the sheet in Paper Mode). App CSS over the page shell's `.dv-hero`.
- **Databases**: a node of kind `database` in the tree. Rows, properties and row pages are the kit's `MemorySource` kept whole in the vault (`kept` table, `db:<id>`, `persistSource` with a store); views are `persistedViews` (`views:<id>`). Inline in a page and linked views are the kit's database block (`databaseBlocks(host)`, `db-host.ts`); a database of its own fills its pane edge to edge (`DatabasePage.svelte`). Add Sample Databases makes Tasks (inline) and the first 151 Pokémon from PokéAPI (sprites as icons, artwork as covers).
- **kit gap**: the kit's row page (`ItemPage`) isn't exported, and a database block leaves showing a row to the app (`openRow`). Writer opens the database in the tab's peek with the row's page over it. Shared notes item 125.
- **kit change**: a block dragged under a plain heading no longer nests under it (`block-handles/drop.ts` `dropDepths`), as Notion; toggle headings are on for Block Tree pages. Tab still nests under a heading (`model/flat.ts` knows depths only). Item 126.
- **kit gap**: `ContentTabs.show` and `openNew` always go to a tab that already has the document; Writer calls `layout.open` for a browser's open-in-this-tab. Item 127.
- Svelte note: state made while a `$derived` runs isn't one of its dependencies, so `Databases.get` bumps a counter it read first once a database has loaded.

## Round 50 (spike/vaults): property names' column, the cover's drag edge

- **kit change**: on a row's page the property names' column was `minmax(6rem, 38%)`, so the gap between a name and its value grew with the page. Now a fixed 10rem (`--dv-prop-label`) in `views/src/page/ItemPage.svelte`, `LayoutProperties.svelte` and `PageWait.svelte`; a name too long for it ends in "…" (the kit's rule was that a label wraps). Stacked under 24em as before. Shared notes item 128.
- **kit bug**: a page with an icon under its cover couldn't drag the cover's height: the icon's row (`.dv-icon` in `views/src/page/PageShell.svelte`, z-index 3, pulled up over the cover) is as wide as the column and took the pointer over the cover's drag edge; on a full-width page that's nearly all of it. Patched: the row takes no pointer events, its children do. Item 129.

## Round 51 (spike/vaults): a pinned view, rows as pages, page text settings, Page History, relations, rollups and formulas

- **Pin a database view to a pane of its own** (`BrowsePane.svelte`, `blockTree.pinned`): "Pin to Pane" in a database's sidebar menu and "Pin View to Pane" in its ⋯ menu dock one of its views between the sidebar and the tabs. It stays whatever the sidebar or the tabs show, hides and shows from a button in the tab bar (⌘⌥\), switches between the database's views, and unpins. A click opens the row as the tab's page, ⌘-click in a new tab, ⌥-click in a peek. Kept per workspace.
- **A row is a page a tab can hold** (`RowPage.svelte`; a tab's document is `<database id>/<row id>`): one bar with Back, Forward, the path, Previous and Next, and the page menu. Inline databases still open a row in the peek.
- **Text settings are per page** (font size, font style, text width, in the page's ⋯ menu), with the defaults in Settings; Focus, Hemingway, Paper and Full Screen are in the same menu, for pages and rows. "Add a Page Inside" is gone from the menus.
- **Duplicate** copies a page with the pages inside it, their text and their databases (rows and views), and points the copies at each other.
- **Page History** (a side-pane tab): the page as it was before the first change, then at most one version every 10 minutes; named snapshots; a version opens read-only with Restore (which keeps the current text first). Up to 100 versions a page, 60 days. Table `versions` in the vault.
- **Relation, Rollup and Formula properties** (`db-source.svelte.ts`, `RelationPicker.svelte`, `DbFormula.svelte`). A database's source is `DbSource`, a `MemorySource` with `relationTargets()` and `setReverse()`, so Edit property shows "Related to" and "Show on". A relation is the kit's ref field, kind `db-<database id>`; one resolver (`setRefResolver`) names rows, opens them and finds them. Two-way relations are kept in step by the app (`mirror`). A rollup is a read-only field whose `formula` is `rollup:{via, prop, fn}`, worked out by a runner that wraps the kit's `formulaRunner()`. Formulas use the kit's formula package (`parasol/formula`, copied at 5328b86d) and its editor. Add Sample Databases adds Projects, related to Tasks, with two rollups and a formula.
- **kit change**: a calendar item no longer shows the grab cursor at rest (`views/src/calendar/Calendar.svelte`); a click opens it. Shared notes item 130.
- **kit gap**: `PageWriting` (a row page's Paper Mode) has no desk picture, so a row's Paper Mode is the sheet on the plain desk. Item 131.
- **kit gap**: relations between sources are the app's work: `MemorySource` has no `relationTargets`/`setReverse`, nothing mirrors a two-way relation, and there's no rollup. Item 132.
- **kit gap**: the column menu's "Edit formula…" is hidden while a formula is empty, and is always called "Edit formula…" (a rollup's editor opens from it too). A new Formula property starts as `""` so its editor can be reached. Item 133.
- **kit gap**: no picker for a ref field: a field kind's `editor` has to bring its own (search, list, floating surface). Item 134.
- **setup problem**: `@parasolui/formula` wasn't in Writer's kit copy; added as a workspace (it needs `re2js`).

## Round 52 (spike/vaults): Thomas's "More Issues"

- **Add a Database** in the sidebar, under Add a Page: a database at the top level (the command was the only way before).
- **kit bug**: a press on the first letter of a to-do checked it. The box's hit zone was 28px from the row's edge and the text starts at 24px (`editor/src/extensions/list/plugin.ts` `toggleTodoFromClick`). Patched: the zone ends 2px before the row's padding. Shared notes item 136.
- **Rows open in tabs** (`row-clicks.ts`, one listener for the pinned view, a database's page and database blocks): ⌘-click a row in a new tab, middle-click in a tab behind, ⌥-click in a peek. In a table only the name cell and Open do this. The row menu has Open in New Tab (not in a database block: **kit gap**, item 137).
- **Open as full page goes to the row's page**: from a database's page (`onopen` with `page`), its peek, and a block whose view opens pages as full pages (`openIn(view)`). The tab's Back returns to the database.
- **A click on a relation opens its picker**, which lists the linked pages first (a click opens one in the peek, ⌘-click in a new tab, a button unlinks) and then the pages to link. The resolver has no `open` now, so a chip isn't a link of its own.
- **A click on a formula's or a rollup's value opens its editor**, in a table, a card and a row's page: a field kind `cell` (`FormulaCell.svelte`, `live`), with the editor drawn once by the app (`formulaAsk`).

## Round 53 (spike/vaults): the sidebar's sections, no pinned pane, Settings › Workspace

- **The Block Tree sidebar's sections fold** (Favorites, Recents, Pages; the kit's `SidebarSection collapsible`, kept on this device). Pages has a + at its heading's end with Page and Database; the Add a Page and Add a Database rows are gone.
- **The pinned pane is removed** (Thomas: the pane sat where a result of the sidebar belongs, but nothing in the sidebar drove it). `BrowsePane.svelte`, `blockTree.pinned` and its commands and menu items are deleted. Rows still open as a tab's page (⌘-click, Open in New Tab, Open as full page) and in the side peek.
- **Settings › Workspace**: the workspace's name, its icon (the kit's icon picker: an emoji, an icon, or an uploaded image kept as a 96px PNG in the workspace list) and its type. The switcher draws the icon in its button and beside each workspace in its menu (`WorkspaceMark.svelte`).
- **kit bug**: Layout type's dropdown drew its icon in a 36px picture box, far from the layout's name (`views/src/toolbar/LayoutOptions.svelte` passes an icon as TilePicker's `thumb`). Patched: the thumb's box is the icon's size there. Shared notes item 139.
- **kit change**: a table's name cell drew the row's cover as a thumbnail whenever the view's gallery Card preview was set, with no setting of its own (`views/src/table/Table.svelte` `thumbs`). Off in Writer's copy. Item 140.
- **The switcher lines up with the sidebar's rows**: its mark sits centered on the rows' icon column and its name starts where theirs do, at the rows' text size. In its menu each workspace's mark is in the icons' column (it sat a column in), with the current one's check at the row's end.
- **Settings › Workspace's icon is the button**: a press on it opens the picker (the kit's `EditableIcon`); no Choose button.
- **kit change**: a setting's description stops well short of its control (`ui/src/desktop/SettingRow.svelte`: `max-width: min(32rem, 75%)`, `text-wrap: pretty`). Item 141.
- **kit gap**: a radio row's own leading mark isn't read as its icon (`ui/styles/app.css` knows `[data-slot$='-indicator']:first-child + svg` but not `+ [data-menu-icon]`), so the row is inset a column. Worked around with `indicator="none"` and a check of Writer's own. Item 142.

## Round 54 (spike/vaults): Notes rebuilt on the Block Tree's store

Thomas: a Notes workspace shouldn't keep Markdown files in a database; it should be able to hold databases (Tasks) too, and keep the Markdown workspaces' layout (sidebar, notes list pane, the note at full height).

- **Records.** `PageStore` (schema 2) has a `records` table: one row per database row, with its property values (JSON), its page (the editor's JSON), its position, and when it was made and last changed. The kit's `persistSource` still saves a database whole under `db:<id>`; `kept`/`keep` turn that into per-record writes (only changed records are written, their blocks indexed for search under `<database>/<row>`). A database saved whole before is turned into records the first time it's read. Tests: `src/lib/blocks/page-store.test.ts`.
- **Shape.** A vault says which shape it holds (`meta.shape`: `tree` or `notes`). A Notes workspace (`kind: 'database'`) opens on the Block Tree's store with `blockTree.notes` on: a folder is a database node with `folder`, a note one of its records. `src/lib/blocks/notes.ts` has a folder's properties (Name, Tags, Created, Last edited, icon, cover) and first views (a list, a table).
- **Layout.** `NotesListPane.svelte` is docked between the sidebar and the tabs: the folder picked in the sidebar (or All Notes), drawn by the kit's ViewHost (`rowIn="app"`, compact toolbar) under the kit's `ListHeader` with New Note. A note opens as the tab's own page (`RowPage`). Folders and All Notes are never a tab's page (`blockTree.go` hands them to the pane).
- **All Notes** is a read-only `MemorySource` rebuilt from every folder's rows (`all-notes.svelte.ts`).
- **Databases** sit beside Folders in the sidebar; the + adds an empty one or Tasks (the Tasks sample's seed). A folder moves to Databases and back from its menu.
- **Fixed on the way:** a tab restored on a row's page showed the view's list, and in a Block Tree went to the database (`RowPage`: the view lets go of a row it hasn't read yet; that's not a close). A tab that isn't in front now reads its databases again when another tab changes the vault.
- **Not done:** notes of an older Markdown-based Notes vault aren't brought over (its `entries` table is left in the file, unread); folders inside folders; a Tags section in the sidebar; history, Favorites and Recents for notes; moving a note between folders; Markdown export from Notes. `SqliteStore`, `SqliteFS` and `openDatabase` are no longer reached by the app.
- **kit gap (unverified):** with a new row's empty title focused in a row page, the first click elsewhere seemed to do nothing in a test (New Folder after New Note); naming the note first avoids it.

## Round 55 (spike/vaults): Notes workspace, second pass

Thomas, after trying round 54: build what was left out, make a note's bar and Info pane work as a Markdown workspace's, and keep an inset cover inside the sheet in Paper Mode.

- **Note bar.** A row page in a Notes workspace has Bookmark and Focus Mode where Previous, Next and the count were (`RowPage.svelte`); its ⋯ menu has Move to and Export as Markdown in place of Open Database.
- **Properties in the Info pane.** `pageParts.propertiesHere: () => false` takes the properties list off the page; `PageInfoTab.svelte` draws the kit's `PageProperties` for the row with a `ViewModel` of its own.
- **Bookmarks** (`blockTree.marks`, row keys, per workspace on this device), a **Tags** section in the sidebar (`blockTree.tags()`: every folder's tag names with counts) and both as lists in the pane: All Notes' source with only the notes that match (`AllNotes.collect(folders, keep)`). The pane's "shown" is a folder id, All Notes, `bookmarks` or `tag:<name>`.
- **Sort** beside the list's search (the kit's `PanelButton` and `SortPanel` on the pane's view model, through ViewHost's `lead`). Lists start sorted by Last edited, newest first.
- **Folders inside folders.** The tree's `database` kind is re-added with `database` among its children in a Notes workspace; New Folder Inside in a folder's menu; a drag only puts a folder inside a folder. `folders()` walks every level.
- **Move to** (a row's menu, a note's ⋯ menu): `blockTree.moveNote` adds a row to the other folder with the values of the properties both have (by id, else name and type; tags by name, added to the folder when missing), the page and Created, removes the old row, and the note's tab and bookmark follow.
- **Last edited moves as you type:** `DbSource.setBody` stamps the `auto: 'edited'` fields (**kit gap** 144). It's `quiet` while a database is being filled.
- **Old Markdown notes are brought in once** (`PageStore.oldNotes`, `blockTree.bringNotes`): each `.md` in the vault's old `entries` table is read with the Markdown reader into a note in a folder named for its folder, with its front matter tags and its times (a new record now keeps the Created and Last edited it says).
- **Export as Markdown** for a note, a folder or (the command) every folder: `export-pages.ts` takes `folder` (no file of its own) and `front` (tags, created).
- **Inset cover in Paper Mode** is inside the sheet: the sheet grows a strip of its own paper up round the cover, placed with CSS anchors on the cover and the sheet (`app.css`; the cover is the sheet's sibling, so it can't simply be padded). A browser without anchor positioning shows the cover on the desk above the sheet.
- **kit bug** 143: a list row's icon wasn't centered on its title line (patched in `parasol/views/src/list/List.svelte`).
- **Not done:** dragging a note onto a folder (Move to is a menu), a note in several folders' tag colors unified, Plain Text Mode (not offered here: a note is blocks and properties, there's no file to show).

## Round 56 (spike/vaults): kit copy up to kit main (01762ffd, PR 428, the kit's round 9)

- A three-way sync from 5328b86d: 67 files taken, 7 added, 14 that Writer had patched taken in the kit’s form. What the kit now has, so Writer's patches are gone: items 116–117, 119–121, 123, 124, 126–130, 133, 135, 136, 139–142.
- Still Writer's own in the copy: 122 (`ui/src/components/writing/text.ts`, full width's side room) and 143 (`views/src/list/List.svelte`, a list icon's place on its line).
- What changed for Writer: a numbered list that gains or loses a row in an Obsidian note is numbered again from that row (the kit's writer), and a deleted callout takes the blank line before it along. `obsidian-edits.test.ts` says so.

## Round 57 (spike/vaults): Notes workspace, third pass

- **A database shows in the list pane, as a folder does** (`blockTree.listed`: every database of a Notes workspace, not only folders). Its views are tabs in the pane's bar (ViewHost `tabs` with the compact toolbar), + adds a row, and a row opens beside it as a note does. A tab that had a database as its page closes. In the sidebar a database has no rows under it, and a folder opens only while it has folders inside. A new empty database starts as a list.
- **Focus Mode** shuts the notes list pane too (`App.svelte`, `focusWindow`'s `onchange`), and brings it back.
- **Headings** in the side pane (`src/plugins/note-headings/`): the open note's headings from its row; a click scrolls its page to the heading. No zoom into a section: a row's page is the kit's.
- **All Notes and Bookmarks** are one sidebar section, so they sit as close as any two rows.
- **kit change** 147, **Title lines** (`views/src/toolbar/LayoutOptions.svelte`, `list/List.svelte`, `core/view.ts`): with a list's Lines on Auto, how many lines a title may take (Auto, 1, 2, 3). `ListRows.titleLines` takes 3.
- **kit bug** 148, the view settings' pages had different edges (`views/src/toolbar/ViewSettings.svelte`): the first page's rows start at `--g + --p`, the others at their popover padding (8–14px). Every page now keeps the first page's edges, the Close button lines up with the toolbar's Settings button, and Filter's and Sort's foot has no rule above it.

## Round 58 (spike/vaults): the notes list's toggle and two widths

- **Hide and show the notes list** from a note's bar (`RowPage.svelte`, `notes-toggle`), where a Block Tree has Back and Forward; those keep their keys. Show or Hide Notes List (⌥⌘\) works in a Notes workspace too.
- **Expand Pane / Shrink Pane** in the list's header (`NotesListPane.svelte`, `list-wide`): each list (a folder, a database, a tag, All Notes) is narrow or wide, kept per workspace on this device (`blockTree.listWide`), and the pane has a width for each that a drag sets (`blockTree.listSize`, bound to the DockPane's `size`; 300 and 760 to start, up to 1600).
- `docs/sync-plan.md` says who runs sync (each person's own Cloudflare account, never a hosted service), the free plan's daily limits, and three rules that keep one person inside them.
- **kit gap** 149: a press outside a new row's name field only ends the naming (the kit's `clickAway` in `CellEditor`), so the first click on a sidebar folder after + does nothing.

## Round 59 (spike/vaults): data views pass, and Markdown features in Notes

- **Data views** (all in the kit copy, items 150–160 in the kit notes): a click on a property's value in a list row or on a board card edits it in place; a calendar draws the properties its view shows and has a Title lines setting; a board's column names, buttons and cards share their edges, and a card's second line of values starts where the first does; a list's rows have the same margin on both sides; a board card with no cover draws no empty cover box. **kit bug** 149 is fixed in the copy: `clickAway(onAway, { through: true })` ends a typed edit and lets the click act.
- **Inset covers** (`src/app.css`): the scrollbar's room counts toward the cover's end margin, so both sides are 16px from the pane.
- **Notes workspaces get what Markdown workspaces have:** Paper Mode's desk menu (Reposition, Change Paper Background, Turn Off) and a note's own background (**kit gap** 161, patched in the copy); the status bar under a note (words, selected, reading time); Search Notes (⌘P) lists and finds notes and rows by name and text (`blockTree.rowKeys`); the commands Move to…, Bookmark, Move Note to Trash (deletes the row, with Undo), New Folder, Go to Folder…, Go to Tag…, All Notes, Bookmarks, Open Trash, Print… and Teleprompter. Settings › General hides the folder settings and Import there, and its Export buttons export.
- Not carried over yet (from the audit): Find in note, picture bar and spelling in a row's page (**kit gap** 162); zoom into a heading; note versions and snapshots; a Trash for notes; drag a note to a folder; Plain Text Mode; `[[` links between notes; the phone layout; the timer in the status bar.
- "Databases as Sidebar Sections" is designed in Thomas's Journal note of that name, with his picks to tick.
- **A first visit picks the workspace's type** (`Welcome.svelte`, `panes/WorkspaceKindCards.svelte`): with one workspace and nothing in it, the first screen shows New Workspace's three cards. Markdown Files is picked to start and keeps the two buttons (Open Folder…, Keep Notes in This Browser); Notes and Block Tree have Create Workspace, which changes the one workspace's kind and reloads (`firstKind`).
- **A visit during a deploy reloads once** (`index.html`): the page from before a deploy names files that are gone, and the server answers with the app's page instead, so the window stayed blank. A script or stylesheet under `/assets/` that fails to load reloads the page 1.5s later, at most once a minute per tab (`e2e/reload-stale.spec.ts`).

## Round 60 (spike/vaults): Markdown features in Notes

- **Find in note and the page's editor tools** (`panes/blocks/RowPage.svelte`, `lib/blocks/page-editing.ts`): a note that is a row has ⌘F, the table tools, the picture bar, footnotes and toggle headings, as a Block Tree page. **kit gap** 162 is fixed in the copy (163): `PageWriting.editor(id)` carries a page editor's options through `ItemPage`.
- **Spelling** in a row's page and in a Block page: the underline, the suggestions in the right-click menu and Add to Dictionary (`spellCheck()` and `textItems`, moved out of `App.svelte` into `lib/blocks/page-editing.ts`).
- **Links between notes** (`lib/blocks/page-links.ts`): `[[` and `@` in any page find notes, rows, pages, folders and databases across the workspace; the chip holds the id, so a rename shows; a click opens it (⌘-click in a new tab; a folder or database shows in the list pane). One mention source for the whole workspace replaces `BlockPage`'s own, and every database is read shortly after the workspace opens (`blockTree.readAll`) so its rows can be found and named.
- **Zoom into a heading** (`plugins/note-headings`): Headings drills into a heading of the open row; Zoom In (⌥⌘↓) and Zoom Out (⌥⌘↑). Each row's path is kept on this device (`blockTree.section`, `setSection`) and given to the kit through `PageWriting.section`.
- **Trash for notes** (`lib/blocks/page-store.ts`, schema 3: `records.trashed`; `db-source.svelte.ts`, `databases.svelte.ts`, `panes/blocks/PageTrash.svelte`): a deleted row (a note, or a database's row) moves to the Trash with its text, leaves lists, search, tags and counts, and can be restored or deleted forever; the toast's Undo puts it back; a `.parasol` backup keeps the Trash. **kit gap** 164: the list's own row menu still says "Delete" and its toast "Deleted …" (both move the row to the Trash).
- **Versions and snapshots** (`plugins/page-history/PageHistoryTab.svelte`, `blockTree.rowEdited`, `snapshot`, `restoreVersion`): Page History lists, shows and restores the open row's versions, saved as a page's are; Save Snapshot works in Notes; a moved note keeps its versions (`moveVersions`). Not done: comparing a version side by side.
- **Drag a note to a folder** (`lib/blocks/note-drag.ts`, `NotesListPane.svelte`, `PageTree.svelte`, `PageTreeRow.svelte`): a note (or the selected notes) dragged from the list onto a sidebar folder moves there, onto Bookmarks it is bookmarked; the row under the pointer is ringed as the sidebar's own drops are. **kit gap** 165: the views' row drag can't leave the view, so the pane follows the press itself.
- **Phone layout** (`App.svelte`, `NotesListPane.svelte`, `RowPage.svelte`): under 560px a Notes workspace is home (the sidebar) → the list → the note (the kit's `MasterDetail`), the note's Back says "Back to {list}", the side pane is a sheet, and there are no tabs or splits. **kit gap** 166 (the toolbar's sidebar button can't be turned off), 167 (`onopen` is silent for the row already open) and 168 (`addRow` always starts a rename) are worked around in the app.
- Tests: `e2e/notes-features.spec.ts`; `page-store.test.ts` (Trash round trip, an old vault gains the column).

### After round 60

- **The writing timer shows in a note's status bar in a Notes workspace.** The Timer plugin was on and in Settings, but a row's page drew its own status bar without it. The app now shares the timer (`src/lib/blocks/status-timer.svelte.ts`) and `RowPage` passes it to `WritingStatus`.
- **On a phone a visit starts on the note that was open last**, with its list and the sidebar behind it (Back, twice). It started on the sidebar before.
- **Databases as sidebar sections is shelved.** Thomas: the app is about notes, folders and tags for now.
- **Databases are put away in Notes workspaces.** The sidebar's Databases section, the folder menu's database toggle, and the New Database and Add Sample Databases commands are hidden (`src/lib/blocks/features.ts`, `NOTES_DATABASES`). The code and stored databases stay; `localStorage['parasol-writer:notes-databases'] = '1'` shows them, which is how the e2e tests still cover them.
- **The writing timer is per browser tab.** **kit change** (item 169): `createWritingTimer`'s new `perTab` option keeps a session in progress in sessionStorage, and the length and Play sounds in localStorage. Before, a second tab opened during a session asked "Pick up where you left off?".
- **Settings › Sources.** Each workspace chooses where its icon picker and image pickers look: Tabler, Iconify and the Cleveland Museum of Art are switches, and a set of your own is a name and a link to a JSON list (`src/lib/sources/custom-set.ts`). A source that needs code goes in `src/local/`, which git ignores (`src/lib/sources/local.ts`). `docs/custom-sources.md` explains both. The kit's `setIconSources` and `setSources` take a new list at any time, so no kit change was needed.
- **Sources live in the workspace.** A Notes or Block Tree workspace keeps its sources in its database (`meta`, key `setting:sources`; `PageStore.setting` / `setSetting`), so a backup has them; a copy in this browser feeds Copy Sources and Markdown Files workspaces. A set can also come from a JSON file, whose list is stored in the workspace. Sync will need to carry `setting:*` keys.
- **Phone app shell (Capacitor 9, iOS).** Added on `spike/capacitor`: `capacitor.config.ts`, `ios/`, `src/lib/native.ts`, `docs/mobile-app.md`. In the Simulator a Notes workspace (SQLite on OPFS) opens and keeps its notes through a quit and a reinstall. **setup problem**: the keyboard covers the caret with `@capacitor/keyboard` 9 in all three resize modes on iOS 26.3; without the plugin the page slides under the status bar. Not run on a phone; Cloudflare Access not tried.
- **Phone app keyboard.** The app lays itself out above the keyboard from the height the shell reports. **kit gap** (item 170): the editor's keyboard bar and docked menus read only the visual viewport, which does not shrink in a native web view; the copy adds `setKeyboardInset(px)` to `parasol/editor/src/ui/touch-dock.svelte.ts` and exports it as `@parasolui/editor/keyboard`.
- **Native keyboard toolbar (iOS).** The editor's tools are drawn by the shell as a glass bar on the keyboard; the prediction row is hidden (not a public API, see docs/mobile-app.md); a phone's note has no status bar and its timer is in the three-dot menu. **kit gap** (item 171): PageEditor could only draw its own keyboard bar; the copy adds `setKeyboardToolbarHost` (touch-dock.svelte.ts) and `KeyboardToolbarHosted.svelte`, which reports the tools to a host and runs the one pressed.
- **Phone app on a real iPhone.** `npm run ios:phone` signs with the team and app id in `.env.local` and installs on a connected iPhone. The prediction row's switch moved to `capacitor.config.ts`. Restore from Backup works in the shell (the Files picker opens for a `.parasol` file).

- **Keyboard toolbar, second pass.** In a list Outdent, Indent, Move up and Move down come first; Format (Aa) is a second row with a way back; Delete and More (the block's own menu) are new; Turn into left the bar for More. A note's text runs to the bottom of a phone's screen and fades out. Kit side (item 171): `KeyboardTool.layer`.
- **Phone polish.** Hover styles are built inside `@media (hover: hover)` (build/hover-media.ts), so a touch leaves none behind. A phone uses the kit's Large density, with rows and buttons taken to 44pt in app.css. A full-height dialog starts under the status bar and every dialog ends at the keyboard. The keyboard and its bar are light or dark as the app's theme is. **kit gap** (item 172): the kit's own `:hover` rules aren't inside a hover media query; DesktopShell has no way to ask for Large density (the app sets the attribute on its element); Large density's rows are 36px, under Apple's 44pt.
- **Block panel in the keyboard's place.** Add block shows every block as two columns of chips where the keyboard was (the web view's `inputView`); an Image button opens the media chooser. Kit side (item 171): `KeyboardTool.grid`, `insertBlock` and `blockItems` in keyboard-toolbar.ts, and the hosted toolbar's `onpick`.
- **Recording into a note.** A native recorder (ios/App/App/Recorder.swift: segments, pause for a call, screen-locked recording, Apple's on-device transcription on iOS 26) behind `src/lib/recorder`, with MediaRecorder in a browser. An `audio` block plays it (app extension, as the PDF block is). A Notes or Block Tree workspace keeps the file in a new `files` table, since its pictures are `data:` addresses in the page and a recording is too big for that. No kit change: the `/` item comes from the extension's `slashItems`, and the bar's Record tool is added by the app's toolbar host. **kit gap**: `Uploads` has no way for an app to keep a file outside the page in a database-backed editor short of replacing the whole uploader; an `attachment:` scheme the kit's media blocks resolve through `mediaPaths.blob` would let pictures move out of the page too.
- **Record card, live words, Live Activity.** The record screen is the kit's Drawer, laid out after the recorder mockup (mono timer, a level meter in the chart colors, the words, Pause and a ring Stop). Live words are the spike's LiveCaptions (an AVAudioEngine tap beside the recorder into SpeechAnalyzer). The Live Activity needed a widget extension target, added with the xcodeproj gem; its intents are compiled into the app too and call the recorder through `RecordingControls`. **setup problem**: a nonisolated `async` method runs off the main thread, so the recorder reported its last state there and `MainActor.assumeIsolated` trapped (a crash on Stop and Discard, in commit 81fedb8 only); the recorder is `@MainActor` now.
- **Record card as a native sheet.** On the phone the web card popped in and changed shape: the keyboard left (resizing the page), the microphone started on the main thread, and the web animation ran, all at once. The card is now a SwiftUI sheet the shell presents first; the web app keeps deciding what happens to the recording. The rule from here: the editor and panes stay web, and what slides over them on a phone is native.
- **Block card and screen slides.** The bar's More is a native sheet of the block's actions; the rows are the editor's (**kit change**: `KeyboardTool.card`, `blockCard`, `runBlockCard`). The move between the notes list and a note ran 150ms and started in the same frame the note was drawn, so on the phone it looked like a cut: it runs on the page clock now and starts two frames later (**kit change** in MasterDetail and DesktopShell). **kit gap**: no block drag on a touch screen, and no List format in the block menu.
- **Automatic backups to a folder (Settings › Backups).** Thomas's Notes workspaces were lost when the browser they were in dropped its storage; only a manual backup from two days before brought one back. A Notes or Block Tree workspace now backs up to a folder the person picks: a snapshot of the database when it has changed and the last one is 15 minutes old, thinned by a calendar ladder (hourly for a day, daily for 30 days, weekly for a year, yearly after), with every image and recording written once by SHA-256 beside the snapshots. `src/lib/backup/` (ladder.ts, snapshot.ts, backups.svelte.ts), `src/panes/BackupSettings.svelte`, the vault's worker (`snapshot`, and a restore that asks for media), `docs/backups.md`. Chrome and Edge only; the phone app is not done.
- **Images in a vault are `data:` addresses in the page's text**, and a page's versions repeat them, so a snapshot has to take them out of text, not only out of the `files` table. They would be simpler to back up, sync and deduplicate as stored files. **kit gap**: the editor has no uploader seam for images in a host's own storage (the kit thread lists it as not built).
- **Settings sections in their own components had no section styles**: the `.pw-settings-section` and `.pw-settings-heading` rules were scoped to Settings.svelte, so Workspace and Sources drew their headings as plain text. The rules are global now.
- Tests: `src/lib/backup/ladder.test.ts`, `snapshot.test.ts`, `e2e/backups.spec.ts`.

- **kit change** A menu row that shows a check carries no keyboard shortcut. A check row keeps room for its check after the shortcut and a plain row doesn't, so the shortcuts on "Hemingway Mode" and "Enter Full Screen" ended at different edges. Notion never puts both on one row, and Thomas picked that rule (Dec 21) over a column for each. Removed the `Shortcut` from the mode rows in `src/App.svelte` and from the three check rows in `parasol/ui/src/components/writing/writing-menu.svelte`; the keys still work and show in the command palette. A first fix (a CSS rule that gave plain rows the check's room) was taken out again. Reported as item 177.
- **kit gap** A list row's or board card's date is long ("December 20, 2026 11:14 AM") unless the view is in `columns` mode, so a phone's rows wrapped to three lines. Patched `parasol/views/src/parts/ItemFields.svelte`: the date is short (`shortWhen`) when the shell is in its narrow stack too. Reported as item 178.
- **kit gap** Importing one constant from the Writing settings (`WRITING_SETTINGS_PAGE`, for the app's list of Settings pages) pulled the whole 64 KB settings component into the first script, since the constants were declared in `writing-settings.svelte`'s module script. Patched: they live in a new `parasol/ui/src/components/writing/writing-pages.ts`, re-exported from the component and the index. Reported as item 179.
- The phone's cold start no longer flashes white: the launch screen is a named color (light and dark), the web view is see-through over the page's last background color, and the kit's boot script paints the saved theme's background before the stylesheet loads (`pageColors: true`). Measured in the Simulator: about 0.87 s passes in process and WebKit start before any of our code runs, 0.16 s in CSS, script and mount, 0.3 s opening the workspace. Lazy loading the command palette, Trash and the formula editor took 6% off the first script and did not move the start time; starting the SQLite worker before mount is the next thing to try.
- A 53-minute recording made with the phone locked ended with its audio in the note and no words, and no message. Live text stopped whenever the app left the front (by design: "nobody sees it"), so at Stop the whole file had to be transcribed again, a wait of minutes during which the phone locking, the app leaving or the web view reloading loses the result; and a transcription that came back empty with no live words wrote nothing and said nothing. Now live text keeps running while the recorder records, locked or not (`LiveCaptions` in `ios/App/App/Recorder.swift`), and tracks whether it heard everything (no model, a failed session, a change of microphone, a dropped buffer). Stop settles the draft words and hands them over; when they cover the recording the app writes them at once and skips the second pass. Otherwise the saved audio is transcribed as before, and an empty result now shows a message. Compiled, not yet run on a phone: whether iOS lets the speech model run with the screen locked is the thing to check there (if it refuses, the session's failure is caught and the old path runs).
- **kit gap** The theme's System choice always means the kit's plain Light and Dark, so an app whose own pair is another (Warm Studio Light and Dark here) can't follow the system with it. Patched: `ThemeOptions.system?: { light, dark }` in `parasol/ui/src/theme.svelte.ts` (read by `shown`), and the same option in `parasol/ui/theme-boot.mjs` (`bootTheme` and `themeBootScript`; added to the script only when given, so existing script hashes don't change). The picker's System card still draws the plain Light and Dark halves. Reported as item 180.
- **kit gap** `rowPages` wasn't exported from `@parasolui/views`, so the app couldn't fetch a note's page chunk while the database opens. Patched: one export line in `parasol/views/src/index.ts`. Reported as item 181.
- **kit gap** The Notes list view has no option to hide its trailing "+ New" row, which doubles the header's New Note on a phone. Hidden with CSS in `src/panes/blocks/NotesListPane.svelte`. Reported as item 182.
- The phone app's default theme follows the system (Warm Studio Light in Light Mode, Dark in Dark Mode), so the launch screen matches for anyone who hasn't picked a theme. iOS draws the launch screen before the app runs and it can only vary by the system's appearance; most apps avoid the mismatch this way.
- Speed, round two. A cold start now shows a kept picture of the note the moment the launch screen goes (about 0.8 s, from 1.25 s), when the app was left on a note with no keyboard up; the real page takes over at about 1.5 s. The note is ready for typing at about 1.3 to 1.4 s, from 1.6 to 1.7 s: a phone's visit starts on the note with the list drawn behind it afterwards, the note's chunks load while the database opens, and audio players are made after first paint. The launch screen itself is about 0.8 s, of which 0.45 s is the system's zoom from the icon. Not done: splitting the 2.8 MB first script, starting the database from a tiny entry script, a stored first frame. Simulator only.
- The kept launch picture is gone. It was a look-alike: it took no touches, could show the wrong note for a second, only applied when the app was left without the keyboard up, and left an image of the note in Caches (deleted once at start now). In its place a phone start draws the real note page from a small kept copy of the note (`src/lib/first-screen.ts`, `src/panes/blocks/StartNote.svelte`) before the database opens, then hands over in place to the real page: same scroll, room held for pictures, a tap on the copy becomes the caret. The copy is capped at 300,000 characters, drops `data:` pictures to their sizes, and is never written back. Simulator, Release: the note's text shows at about 1.2 to 1.3 s (1.3 to 1.5 s before, 0.7 to 0.85 s with the picture); typing is ready at about 1.7 to 1.8 s, about 0.2 s later than before, because the page mounts twice. The launch screen still shows until about 1.2 s: WebKit runs the page's first script at about 1.0 s and the app takes 0.23 s more to mount, which only something drawn natively could cover.
- The phone opens on a Home dashboard (`src/panes/phone/`, `src/lib/phone/`): the workspace switcher, Search and a gear; the date and a greeting; three Recent cards; four tiles with counts (All Notes, Bookmarks, Folders, Tags); and a capture dock (Note, Voice, Photo) that files into a default folder, remembered per workspace and also in Settings. Folders and Tags open lists, then notes, then the note; every Back names where it goes. Inside lists a bottom bar has Home, Search and New (New Note or Voice Note, filed into the folder shown). Sort and View Options moved to a menu on the list's title. A quick note is a sheet whose title placeholder is "New Note" and the date, which is also its title if left alone. The app opens on Home unless it was left on a note under five minutes ago, and Home draws from a kept copy before the database opens. Not built: Scan (needs a native document scanner), and a search field drawn by iOS (it is a web field pinned above the keyboard). Photo opens the camera through a file input and is untested: the Simulator has no camera. Desktop and iPad are unchanged.
- **kit bug** A MasterDetail nested in another's pane inherited the outer one's open state: its stack CSS used descendant selectors. Patched to child combinators (`.parasol-stack[data-open] > .parasol-stack-detail` and the like) in `parasol/ui/src/desktop/MasterDetail.svelte`. Item 183.
- **kit gap** `sidebarLink` wasn't exported from the desktop entry, so app code in the sidebar slot couldn't register with the shell. Patched: one export in `parasol/ui/src/desktop/index.ts`. Item 184.
- **kit gap** Worked around in app code, item 185: MasterDetail's history entries share one key (`parasolDetail`), so nested ones collide; the shell and stack boxes use `overflow: hidden`, which focus in an off-screen pane can scroll (the app sets `clip`); a second Drawer opened over a modal Drawer is inert; Toaster has no offset option; a Drawer's header keeps its end padding with `showCloseButton={false}`.
- Loading a Markdown folder with many notes froze the page: 2.7 to 3 s with 1,000 notes, 13 to 14 s with 2,000. After reading the files, the workspace filled in each note's time, snippet and tags with a wait between every two notes, and each wait let the tag list, the sort and the list run again over every note. The wait is now before the pass, so all the notes change in one go (`index` in `src/lib/workspace/workspace.svelte.ts`). Measured on a production build with 2,000 notes: the longest task is 0.12 s. A unit test counts how often a half-filled list is seen during a load (398 before with 200 notes, 0 now).
- Offline, checked on the production build with the network off: the app opens and reloads, a note saves and is there after a reload, and Settings, Gallery and Table open. A new test in `e2e/pwa.spec.ts` keeps it so.
- The phone's cards and keyboard, after a day on a real iPhone:
  - The default folder is picked on a card iOS draws, as tall as its rows (`ios/App/App/PhoneCards.swift`, `src/lib/phone/native-cards.ts`). A browser gets the web sheet, also as tall as its rows.
  - Note and Photo on the dock make a note at once, named for the day ("New Note, Dec 21"), and open it with the caret in the text. One left with nothing in it is deleted. The quick note sheet is gone.
  - Search is a native field on the keyboard; what is typed goes to `PhoneSearch.svelte`, which draws the results.
  - A list's rows run on under its bar to the bottom of the screen and fade out behind it, and at the top once scrolled (the kit's `edgeFade`). The cause of the faded bar: the fade meant for a note was a mask on the whole main area, bar included.
  - The page no longer ends at the keyboard. It runs on behind it, and what scrolls gets the keyboard's height as padding. The editor thinks a line behind the keyboard is in view, so `native.ts` brings the caret above it.
  - **setup problem** WebKit won't open the keyboard for a caret a page places by itself. Capacitor has a switch (`setKeyboardShouldRequireUserInteraction`); it is on only while a new note opens, so closing a menu doesn't bring the keyboard up.
  - **kit gap** Settings' Close shows an "esc" hint on a touch screen. Item 186.


### The kit at e8215e09, and its offline support

- `parasol/` is a copy of kit main `e8215e09` (18 changes since `01762ffd`: rounds 10 to 13, selected blocks as one box, the offline setting). Most of Writer's patches are the kit's own now and are gone from the copy. Still patched: the nested MasterDetail (183), short dates in a phone's list rows (178), the Writing settings' names in a file of their own (179), System as an app's own pair of themes (180), `rowPages` and `sidebarLink` exported (181, 184), the edge room of Full Width, and no shortcut on a menu row with a check (177).
- **kit bug** The kit's MasterDetail still matches panes inside a nested one (183 isn't in it).
- Offline is the kit's: `offline: { skip, saveOnUse }` in `vite.config.ts` and `offline.start({ toaster, beforeReload })` in `App.svelte`. `build/service-worker.ts` and `src/lib/pwa.svelte.ts` are gone. The timer's sounds are saved too now (100 KB). The iPhone app doesn't start it: its files are in the app.
- The change of worker, tested with the build before and this one at the same address, in Chromium and WebKit, in a Markdown and a Notes workspace: the update is offered, Reload keeps the text, the old saved files go (`src/lib/installed-app.ts`), a dictionary that was used stays, and the app opens with the server gone.
- Found on the way: in a Notes workspace the last 0.7 s of typing wasn't in the vault when something said "save now" (Reload, closing the window, switching workspace, Download Backup). In Safari's engine Reload lost it. `flush()` in `block-tree.svelte.ts` now sends what is waiting and waits for the vault's answer. The first update from the old version still runs the old version's Reload, which doesn't.
- Also gone with the old code: "effect_update_depth_exceeded" errors from its update toast.
- **kit gap** `persistSource`'s `save()` says nothing about when the store has it, so an app has to track its own store's answers. Item 188.
- **docs gap** The offline guide doesn't say what to do about an app's own earlier service worker and its caches. Item 189.
- Found by the full test run: with both side panes open, Edit History's Restore button slid under "Current Version" and couldn't be pressed. The compare bar now keeps to one line, and Preview and Restore are icons when a side is narrow.
- The iPhone app has Writer's own icon: `public/brand/logo.svg` at 1024 px without its rounded corners and edge line, as iOS cuts the corners itself (`ios/App/App/Assets.xcassets/AppIcon.appiconset`).

### Menus on a phone, and tapping into a note

- **kit gap** Menus, dropdown lists and popovers kept their desktop shape on a phone: small, by their button, and cut off or under the keyboard. In the copy they now come up as one sheet from the bottom (`parasol/ui/src/phone-sheet.ts`, `parasol/ui/styles/phone-sheet.css`), with 44pt rows, a title, Back on a submenu, and a drag down or a tap above it to close. It ends above the keyboard. Icons, covers and the paper background use the whole height. They are web sheets, not iOS's own, because they hold live controls (themes, sliders, switches). Item 190.
- **kit bug** Opening Theme raised the keyboard over the themes: the picker leaves its search alone on a touch screen, but the popover's focus trap then focused the first field, which is that search. On a phone a sheet takes the focus itself, and a search field waits for a tap. Settings and the font list too. Item 191.
- **kit bug** On a phone the tap that opened a menu could also press the row that came up under the finger: New on a list's bar started a recording. A sheet now ignores a click whose press began outside it. Item 190.
- **kit gap** Settings on a phone gave a description three words a line beside a wide control. The description now runs under both. The kit's touch sizes reach dialogs and sheets too, as the density is set on the page. Items 186 and 192.
- Tapping into a note sometimes took several taps. A tap while the note was still sliding in landed on the screen under it and was lost; one on the kept copy at a start put the caret in place but no keyboard. `keepTap` in `src/App.svelte` keeps such a tap and makes it a tap on the text once the page is there, with the keyboard.
- The keyboard now leaves the caret's line two one-line blocks of room (`--pw-caret-room` in `src/app.css`, `caretUp` in `src/lib/native.ts`), as it opens, as you type and as you move the caret. Before, the line sat right on the keyboard's bar.
- Theme and Settings are screens on a phone: edge to edge, solid, in from the side, with Back at the top and by a swipe from the left edge. A theme pick stays, to try another. Neither shows Look, which is a desktop window's layout. In Settings nothing pressed is under 44pt, and switches are half as big again. **kit change** `data-phone-sheet-size="page"` on a popover, SettingsDialog's own phone layout, and AppearanceSettings without `look`. Item 193.
- A page's three-dot menu is a card iOS draws in the phone app (`PhoneCards.swift`, `src/lib/phone/page-card.svelte.ts`), as the recorder's is: real switches, a second page for a row with choices, and rows that follow the page while it is up. A browser keeps the web sheet. The rows are written twice, in the bar's menu and in the card's list, so a new row goes in both.
- **kit bug** Going back from a note was slow to start on a phone. The screen that is away was `visibility: hidden`, so WebKit drew all of it again before it could slide; a shadow put on as the slide began redrew the page too; Home had a filter animated over it; and Back waited two frames meant for a page that is still being drawn. In the Simulator, from the finger lifting to the first movement: 335 ms to about 100 the first time, 145 to about 100 after. Item 194.

### Phone: closer to native (Dec 21)

- Settings, a page, Back, Back lands on Home. **kit bug**: the dialog's rows pushed the shell's stack under it (`SettingsDialog.svelte`).
- Home's gear and a list's New are iOS's own cards, as a page's menu is. The cards' colors are read once and kept, and the first card is prepared after start. Simulator, Debug: the page's freeze on the way to a card 211 ms before, 114 ms now. Not measured on a phone.
- Theme and Settings slide in without a freeze on the way. **kit bug**: every theme card was drawn during the slide.
- Settings is centered; its buttons and lists are drawn 36px with wider padding and rounder corners, and take a finger's 44px; a text field stays beside its label. **kit gap**.
- `npm run ios:phone` installs a Release build (`IOS_CONFIG=Debug` for Safari's inspector).
- No grips or picture bars under a finger. Hold a block and move to drag it; hold a photo, embed or divider for its actions; tap a photo for a full-screen viewer drawn by iOS (`ios/App/App/PhotoViewer.swift`): pinch, double tap, drag away to close, Share. **kit change**.
- A tap anywhere under a note's text gives a line to write on. **kit bug**: the lowest strip of the screen ignored it. The line keeps its two lines' room when a photo above it finishes loading.
- Several photos picked at once all go in, in order. **kit bug**: only the first was kept.
- The Default Folder card closes once. A card put away without a pick answered nothing, which read as "no native card here" and opened the web one after it (`PhoneCards.swift`, `native-cards.ts`).
- Settings' pages slide over its list and off again (**kit gap**, item 203), and a dropdown's sheet slides up instead of being there at once (**kit bug**, item 202).
- Appearance's Theme opens the Theme page (**kit gap**, item 204). Descriptions have more room under a control (**kit change**, item 205).
- Settings on a phone has no Export Note: no note is open there. A note's three-dot menu has it.

### Two bugs found by grading (Dec 21)

- ⌘Z just after a new note's title and text took the title back to Untitled. Typing joins the app's history when it is saved, 0.7 s after a pause, so until then the rename was the newest entry. Typing not saved yet now counts as newest (`ahead` in `note-session.svelte.ts`).
- Text whose save failed was dropped when another note opened: its copy went to the same storage and failed too. The session now stays, so opening the note shows the text, saving is tried again every 5 s, and the window asks before it closes (`note-views.svelte.ts`). The open note's failed save is tried again by itself too.
- Still open: closing the tab can lose the last words typed. A save that survives closing is coming in the kit.

### Kit update to PR 449 (Dec 21)

- `parasol/` is at kit `ffd121cb`. Kit versions replace Writer's patches for photo upload, a tap under a page, the shell's stack, a picker's cards and colors on a phone, and search fields that wait for a tap. The phone sheets (`phone-sheet.ts`, `phone-sheet.css`) and Settings' phone layout are still Writer's own.
- The emoji list comes with the kit now, not from Iconify, so emoji search works offline.
- A folder of a Notes workspace that can't be read says so, with Reload. The kit then saves nothing to it, so what it has stays. A failed save is said too, and saving everything before a new version loads (`saveNow` in `databases.svelte.ts`) uses the kit's `flush`, which fails if something wasn't kept.

### Landscape, paper's edges, and a native list bar (Dec 22)

- **Landscape is the portrait app, wider.** A phone on its side is wider than the stack's 560px, so the desktop panes came up. **kit change** (`parasol/ui/src/viewport.svelte.ts`): `viewport.handheld` is a touch screen whose shorter side is under 500px, and `viewport.phone` is true there. `DesktopShell` (full window, `stack`), `MasterDetail` in a stacked shell and `SettingsDialog` stay stacked, and the kit's phone media queries also match `(max-height: 499.98px) and (pointer: coarse)`.
- **Back upright it stayed a desktop.** The panes' least widths add up to more than a phone's width, and iOS keeps a page as wide as what is in it, so the shell never measured under 560px again. A media query on the window isn't enough: while the phone turns there is a frame that is neither narrow nor short. The screen's own size doesn't change, so `handheld` goes by that.
- Paper Mode has no fade at the bottom of a phone's screen, and its desk runs under the strips beside the camera.
- **The bar under the lists (Home, Search, New) is iOS's own glass** (`PhoneListBarView` in `ios/App/App/PhoneCards.swift`), as the search field is. It is over the whole page, so `PhoneBar.svelte` takes it down when a note, Search, a sheet or a dialog is in front. A browser keeps the page's own.
- Home in landscape: the capture dock is one row, and the four tiles are too.

### Search with SQLite's FTS5 (Dec 22)

- **Search in a workspace kept in SQLite is an index now** (`src/lib/blocks/search-index.ts`): one FTS5 entry per note or page, with its title, tags and text. ⌘P and the phone's Search both ask it. Before, ⌘P checked every block for the exact phrase, and the phone scanned every note in memory on each key.
- Every word typed has to be there, in the name, the tags or the text, each from its start. "Quotes" keep words together. A note named exactly so is first, then a name that starts so, then the words in the name, then SQLite's own ranking. When nothing starts with a word, words that have it inside are tried, which also covers Japanese and Chinese.
- The index keeps no copy of the text (`content=''`), so the line under a result is read from `blocks`. Each save writes its own note's entry in the same transaction. A save never fails because the index did: the index is marked and made again.
- On opening, whatever the index doesn't have as the vault does is indexed, 50 notes at a time. That covers a vault from before the index, a restored backup, and changes made by an older version.
- **Backups leave the index out** (`isSearchTable` in `snapshot.ts`). They refused a database with a virtual table in it, and everything in the index comes from the notes.
- 150 whole books (85 MB of text) in Node on a Mac: 5 to 178 ms a search, a 69 MB index in a 311 MB database, 2.8 s to make it from nothing.
- Known: a folder still loads all its notes' text when it opens and is saved whole, which thousands of long notes would strain.

### Text no editor has opened, notes a build brings, and dates (Dec 22)

- **Search missed text whose note had never been opened in the editor**: a voice note's transcript, a capture, an imported note. A block gets its id when an editor first opens the page, and only blocks with one were kept in `blocks`. Those at the top of a page are kept now with an empty id (`blocksOf`), and a vault from before is read again once on opening.
- **Notes a build of the phone app comes with**: `IOS_BRING_IN=notes.json npm run ios:phone` puts them on the phone as a folder of their own, once (`BlockTree.bringPack`). The web app never asks for them.
- **kit bug** The kit's `MemorySource.setBody` stamps Last edited itself since PR 449, also while notes are being filled in, so notes brought in and restored lost their date. `quiet` is on `MemorySource` now (`parasol/views/src/sources/memory.svelte.ts`). Item 218.
- 100 whole books in one folder (45 MB of text) took 1.6 GB of memory in the Simulator: the folder reads every note's text.

### A folder reads each note's text when it's needed, and saves one note at a time (Dec 22)

- **Saving.** The kit's `persistSource` hands over the whole source on each save, and the vault then deleted any record that wasn't in it, so an out-of-date window could delete or undo another's work. `dbStore` (`src/lib/blocks/db-store.ts`) sends only what changed (`PageStore.change`): the rows with new values or text, the properties and order if they changed, and the rows taken away here, by name. A text saved over one that another window changed keeps that one in Page History.
- **Loading.** A folder opens with its rows and how each note starts (`openings`: 8 blocks, 600 characters, the first picture's place). The kit's `bodyLoaded`, `loadBody` and `previewBody` do the rest: the page waits for its text, and cards and lists draw the opening. One way at every folder size.
- **Read ahead:** the note under the pointer or finger, and the ones before and after a note that has been open 150 ms, up to a million characters each. **Kept:** 20 texts or 10 MB (5 MB in the phone app), never letting go of one that is open or not saved.
- **SQLite detail:** `records.doc` comes before `modified` and `trashed` in a record, so listing rows read past every text. The `records_list` index has those columns.
- A note that moves to another folder is saved there before it leaves the old one.
- **kit gap** `persistSource` has no save of only what changed, and still copies all of a source's rows for each save.

### Turning the phone, and a note's side margins (Dec 22)

- **Margins:** the kit's page has 10% of its width at each side, 39px on a phone. Now 24px (**kit gap**).
- **Turning a whole book** left the old layout on screen, cut off, for 1.3 to 1.5 seconds. Two causes, both only in Safari's engine:
  - `text-wrap: pretty` on every paragraph: 155 ms to lay out 2,100 blocks, 14 without. Off on phones, where the lines are short.
  - **kit bug** `@scope` around the look and flourish rules: the engine looks for the scope again for each rule and element. Styling the page took 220 ms, 82 without, and a turn does it several times. Writer has one look, on `<html>`, so its copy uses `:root` and `:where()` rules. Every computed style of the first 600 elements is the same.
- **Search** on the phone ran one search per letter typed, in order, so the one you wanted waited for "ro" and "roo". Now it runs one at a time and skips to the latest. A single letter is no longer marked inside other words.

### Kit update to PR 451 and 452 (Dec 22)

- **Saving a folder** now runs on the kit's `SaveLine` and `askBeforeLeaving` (`@parasolui/ui/unsaved`): a failed save tries again by itself, and closing the window asks while something isn't kept. `dbStore` does the whole job. **kit gap** `persistSource` can't sit over a source that reads its texts on demand: it takes a text that was let go of as deleted. Item 224.
- **kit bug** `set data` on `MemorySource` clears the undo steps now, and it was the only way to have values worked out again. Writer's copy has `recalculate()`. Item 223.
- **Markdown:** the kit keeps raw HTML and `$$` math as they were written, and reads underlined headings as headings. **kit gap** Such a paragraph is escaped line by line once it is edited; Writer writes its own lines (`sourceOf` in `note-file.ts`). Item 225.
- `can.editFields: false` now also stops new options being typed in a picker, which stopped new tags. `NoteTags` takes the field commands away instead.
- An export no longer comes out empty when a page has a block from a newer version.

### A phone's note bar, and the side pane as iOS's own card (Dec 22)

- **The bar** is Back (an arrow), the note's title, ⋯ and the side pane. Bookmark is in the ⋯ card. A phone has no Focus Mode, by button, key or command: a note already has the whole screen.
- **The title** opens a card with where the note is: Home, its folders and the note, as a tree. A folder goes to its notes.
- **The side pane** is the same card as ⋯, with iOS's own segmented control for its tabs. A plugin's tab says what it has there with `card` (rows); one without it has a row that opens its panel in the web sheet. Headings are a tree, each with a button that zooms into its section. Info edits tags, tick boxes and typed properties in place; dates and relations open the panel. History saves a snapshot, shows a version, and a swipe deletes a snapshot.
- The card's rows can now have a level, a second button, a swipe to delete and a line of text to ask for (`MenuRow` in `native-cards.ts`).
- An earlier version's text had no margin at its sides, and left the bottom of a phone's screen empty: it uses the kit's `Dialog.Body` now.
- In a phone's browser the side pane is still a web sheet, with round tabs a finger's size.

### A private copy, and signing in to it (Dec 22)

- **The Worker** (`server/worker.ts`) serves the same app behind Cloudflare Access. It checks Access's signed token itself on every request, files included, and answers nothing until it's set up. It says who is signed in, and echoes on a WebSocket.
- **The phone** signs in with Access's OAuth for apps (`Account.swift`): the page opens in iOS's sheet, and the tokens stay in the Keychain and in Swift. Settings › Account, in the phone app only.
- **Tried against a stand-in** for Access (`server/dev-access.mjs`): signing in, renewing after the token ran out, a WebSocket, and strangers turned away. Deployed behind the real Access: strangers get nothing, and only the app's own redirect address can register. Signing in there is still to try.
- **docs gap** Access's own metadata names the path that was asked for (`/api/me`) as the resource, so a token asked for with it may be for that path only. The app asks for the whole address.
- The manifest is asked for with the sign-in cookie (`crossorigin="use-credentials"`): without it, Access would turn the browser away and the private copy couldn't be installed.
- **setup problem** `wrangler dev` stops when its runtime is older than the config's `compatibility_date`, and when a build replaces `dist/` under it.
- Settings on a phone no longer has a Focus Mode page.

### Sync for Notes workspaces (Dec 22)

- **Turned on per workspace** in Settings › Account, which a private copy now has in a browser too. Until then nothing is sent, and the public site has no such page. The same page lists the workspaces on the account, to download or delete. A cloud beside the workspace's name shows the state, and there is a Sync Now command.
- **How it works** is in [sync-plan.md](sync-plan.md): items instead of an outbox of changes, SQLite triggers that note what changed and what it was, and a Durable Object that numbers changes and refuses one made to an old version. No D1.
- **Two versions of a note** are merged block by block with the kit's own merge. A real clash keeps the later one and puts the other in Page History.
- **Open notes and folders take changes in** while you work (`take` in `db-store.ts`, `databases.svelte.ts` and `block-tree.svelte.ts`), in every tab.
- **The phone** makes its requests and its live connection in Swift (`Account.swift`), so the page never has the token.
- **Tests:** `server/test-cloud.ts` runs the server's own code in Node, for the unit tests and for two browsers in `e2e/sync.spec.ts`. With `SYNC_URL` the same browser tests run against `wrangler dev`.
- **kit gap** `mergeDocs` isn't exported from the editor (item 226), and `persistedViews` can't be told that its store changed (item 227). Both added in Writer's copy.
- **kit bug** A click in the gap between two blocks does nothing: the caret and the focus stay where they were (item 228). Not patched.
- A service worker blocked by Playwright makes the kit's offline check throw (`reading 'waiting'`); only the tests do that.
- **Saves and incoming changes take turns** (`holdSaves` in `db-store.ts`). A save at the moment another device's text was being joined could leave the open note without what was just typed. A busy Mac made the test for it fail, which is how it was found.
- The phone was tried in the Simulator with a browser as the second device: both directions while a note is open, leaving the app right after typing, and changes made while it was away. A workspace of 110 notes (53 MB, most of it books) uploaded in a few seconds and downloaded in 24, on one Mac.

### The find bar in a short note (Dec 22)

- **kit bug** ⌘F's bar covered the first line of a note too short to scroll: it was placed by the nearest box that scrolls right now, and with none it fell back to the text's own top. Writer's copy has `paneOf` (`extensions/scroll/scroll.ts`), which also takes a pane that isn't full yet; `scrollerOf` is as it was for everything else. Item 229.

### Pictures, and a Mac's keyboard on the phone (Dec 22)

- **kit bug** A picture had an empty line under it. The page keeps its spaces (`white-space: break-spaces`), and the action bar mounted in the picture's frame has some between its elements. `.ref-picture-frame` is `white-space: normal` in Writer's copy. Item 230.
- **The last line could sit behind the phone's bar of tools.** When a Mac's or a Bluetooth keyboard takes over in the middle of a note (iPhone Mirroring), iOS says the keyboard was hidden, but the bar stays. The bar now says what it covers (`keyboardBarCovers`, `CapacitorView.swift`), and the note ends above it.
- Two spaces for a period works in the Simulator (iOS 26.3) with the screen's keyboard, slow and fast, after a corrected word, and with a hardware keyboard. It was reported not working on an iPhone with iOS 26.7.1; not reproduced.

### The note pops into place with the keyboard, and an inset cover keeps its paper

- When the phone's keyboard comes up, the note goes straight to where the line you tapped is above it. It was a smooth scroll, started again when the keyboard finished, so it ran on well after the keyboard had stopped. Moving the caret with the keyboard already up is still eased (`src/lib/native.ts`).
- In Paper Mode with Covers set to Inset, the paper behind a cover went missing while the cover collapsed or expanded. That strip of paper belonged to the sheet and was placed by CSS anchors; while the sheet slides it becomes the strip's containing block, and an anchor has to be inside that. One piece of paper now lies behind the cover and the sheet, belonging to the scroll, so it stays put (`src/app.css`). The page's icon is no longer cut off by the cover on the way.
- **kit gap** (patched in `parasol/ui/src/components/paper/paper.css`): the paper's colors and shadow were only readable on the sheet itself. They are `--parasol-paper-white`, `--parasol-paper-sepia` and `--parasol-paper-shadow` on the root now, and the sheet uses them.
- Two spaces not becoming a period on an iPhone (iOS 26.7.1): a build that logs the keyboard's events showed iOS sending the period as it should, and it worked throughout. No cause was found, and nothing was changed for it.

### Writer in Notion (Dec 22)

- **A Notion custom block** in `notion/`: the same app over a Notion database, set up with one command ([notion.md](notion.md)). The build swaps eleven of Writer's modules and one of the kit's, and Writer's own code doesn't know about it.
- **`npm test` runs its tests too**, and two of them fail when Writer changes something it relies on (`notion/block/src/keeps-up.test.ts`).
- **A note's own settings** (Paper Mode and the like) are kept by note in the browser. In Notion they go in a property on the note, and stay when it moves to another folder.
- **Folders and tags can be pages of related databases** there, not only options of a property, and a notes database someone already has can be used, with its tags database (Ultimate Brain's two, say).
- **setup problem** Notion takes no `.md` or audio files with a block, so the Writing Timer's sounds are in the code there.
- **setup problem** Notion's Markdown can't name an uploaded file: a picture goes in with a placeholder address, and its block is then given the file.

### Add icon and Add cover, only over the top of the page

- **kit gap** The two buttons showed whenever the pointer was anywhere over the page. They now show from under the bar to the end of the title, across the whole pane, as in Notion, and stay while their picker is open. On touch they always show, as before. It is a kit rule, so it is patched in Writer's copy (`parasol/views/src/page/PageShell.svelte`), and every kind of page and Writer in Notion get it. Item 232.

### Kit update to PR 465 to 468 (Dec 23)

- **Taken whole:** the security fixes to uploads, colors from data and pasted content; no location in videos, HEIC and AVIF; clicks between blocks; the browser's Back closing dialogs on a phone; finger-sized controls. A file added to a note is still a copy, so the original keeps its location.
- **Patches that are the kit's own now** and came out of Writer's copy: items 219 (the flourishes), 220, 221, 223, 226, 227 and 229 to 232. The rule in `app.css` that turned off `text-wrap: pretty` on phones went too. The one for a note's side margins stays, for a phone held sideways.
- **Kept:** `quiet` on `MemorySource` (item 218). The kit has its own ways now (`setBody` with `outside`, and rows that bring their time keep it), but Writer's source reads the flag for more than that.
- **kit gap** `ui/styles/look.css` still uses `@scope`, rewritten to be cheaper. In Writer it isn't: restyling a 2,650-element note in WebKit takes 173 ms with the kit's file and 80 with Writer's, and turning a phone has frames of 110 to 145 ms again, where Writer's had none over 40. Writer keeps its plain `:root` rules. Item 233.
- The editor now cleans files before an app's uploader gets them. Writer's does it itself (`take.ts`), so it asks for them `raw`.

### The side pane's slide, calmer tooltips, and pasted headings (Dec 23)

- **kit gap** Opening or closing the side pane laid the open note out on nearly every frame (33 times with a book open). Warm, that keeps up; on the first click after the tab has sat unused, it doesn't. `DockPane` has `slide` in Writer's copy: the pane, the note's column and the bars' buttons move as pictures, and the note is laid out at the start or the end (7 or 8 layouts in all). Only the side pane uses it. Item 234.
- **kit change** Tooltips: once one had shown, every control showed its own at once until the pointer was off them all for 400 ms, which in a full window hardly happens, so one sweep of the mouse left 14. Now only the controls beside it are quick, and only when the pointer pauses (100 ms). Anywhere else waits the full 700 ms again, and so do cut-off names and resize handles, always. Item 235.
- **kit bug** A heading pasted from a web page came in as bold text: the browser writes a page's look into each element's style, and the editor read a heading's weight as the bold mark. The same went for a link's underline, a quote's italics and text set in Medium. Item 236. Notes pasted before this keep the extra bold: select the heading and press ⌘B.

### First notes, docs, and a link to the source (Dec 23)

- **Every new workspace starts with two notes** (`src/lib/starter/`). Welcome says how that type of workspace works, and warns wherever the browser (or the phone) has the only copy. Block Examples has every block, with an image, a video and a recording. Both are written once, in Markdown: Markdown Files gets files, and Notes and Block Tree get the same text as documents. A folder you pick gets them only when it's empty. Workspaces that already exist aren't changed.
- **A note with audio in it had no headings in the side pane, and 0 words in Note Info.** Both read the note with a schema that didn't know the audio block. They use the editor's own blocks now (`src/lib/blocks/page-schema.ts`).
- **[Sync your notes](sync.md)** is the way to set up a private copy, from the code to the second device. It replaces `private-copy.md`. The README is written again around the three workspace types.
- **GitHub** is in the sidebar, under Theme.

### Notes and Block Tree catch up with Markdown Files (Dec 24)

- **Icons on tiles.** Folders, tags, All Notes and Bookmarks in a Notes workspace, and pages in a Block Tree, sit on their color's tile, and an emoji takes a background (`src/panes/sidebar-rows.css`, one stylesheet for both sidebars). Change Icon is in every row's menu, and the notes list's own icon is a button. Tags in a Notes workspace have icons now, kept in the workspace, so they're in its backups and its sync.
- **One set of list tools.** Sort, Search and View Options are the same icons in the same places in both, over a hairline. View Options is the short panel Markdown Files had (`ViewOptions.svelte`). In a Notes workspace it sets the folder's own view (`src/lib/blocks/view-look.ts`), and More Options… opens the views' full settings: filters, groups and every property.
- **A Notes list starts with the look of a Markdown one:** the date above the title, and two lines of the note. A list nobody had set up takes it too. A phone keeps its two-line rows. All Notes reads its previews from each note's folder.
- **Import Notes…** works in a Notes workspace, from a folder's menu, Settings and the command bar: Markdown files or a zip, with its folders, tags and images. F2 renames a folder or page.
- **Fixed after (Dec 26):** a Notes gallery's cards had an empty box for a note with no cover. A new view's preview is the Cover property, so the check for "no preview" never matched. A folder's first gallery now shows each note's opening words, as in Markdown Files.
- **kit gap** The views' compact bar couldn't hold an app's own View Options in place of Settings. Patched (`settingsButton`), item 237. The kit has no icon tile for the picker's Background, item 238.
- Still only in Markdown Files: notes inside the folder tree, with its sorting options. A Block Tree has no import.

### The sidebar's labels line up (Dec 27)

- **One text line.** The rows with plain icons at the bottom (Trash, Theme, GitHub, Dev) center them in the 24px a folder's tile takes, so every label starts at 48px; theirs were at 40px. The workspace's icon and name follow, on a phone too, where that icon is larger (`sidebar-rows.css`, `WorkspaceSwitcher.svelte`; checked by `e2e/sidebar-labels.spec.ts`).

### One right-click menu on a misspelled word (Dec 28)

- **One menu.** A right-click on an underlined word opened two: the editor's own, and Writer's spelling menu under it. The spellings, Add to Dictionary, Ignore Spelling and Spelling Settings… are now the top of the editor's menu (`SpellItems.svelte`), and the word is selected, as macOS does. ⇧F10 has them too.
- **kit gap** An extension couldn't add rows of its own to the right-click menu for the text under the pointer (`menuItems` gets only selected text, and only plain items). Patched (`Extension.contextItems`), item 239.
- Looking up spellings takes over 200 ms, so they're fetched as the pointer reaches the word, and the menu waits up to 200 ms for them. It opens with them in it and doesn't grow.

### Focus Mode through a reload (Dec 28)

- **A reload stays in Focus Mode.** It used to end there with the sidebar and both panes still shut: Focus Mode shuts them, and each saves whether it's open. What they were is kept while it's on (`src/lib/focus-panes.ts`), so leaving Focus Mode has them back, and so does opening the app again after closing it in Focus Mode.
- **The notes list's button has a list icon.** It had the sidebar's, and with both shut the two were side by side.
- **kit gap** `focusWindow` hides the sidebar but an app that saves its sidebar's mode saves "hidden", and a DockPane saves itself shut, item 240.

### Folder chips in the folder's color (Dec 28)

- **The folder's chip** in All Notes, Bookmarks and a tag's list takes the color of the folder's icon tile (an emoji's background; gray where there's none). Both list types get it from `chipHue` in `icons.svelte.ts`. A Markdown Files list had the folder's name as plain text in its list, cards and table; it has the same chip now. A Block Tree has no list of notes from many folders.
- **One UI for every type of workspace** is a rule now, in `CONTRIBUTING.md`: each change is checked against all three, and shared.

### The installed app's title strip moves the window (Dec 28)

- **kit bug** Installed with the window controls overlay, the app couldn't be dragged by its top bar. Each card dialog's box covers the window and stays in the page while the dialog is shut, and the kit's rule for layers made it `app-region: no-drag`, which cancels the strip under it. Patched in `parasol/ui/styles/app.css`, item 241. The new test in `e2e/window-controls.spec.ts` works out what a press on the strip does, in each type of workspace.

### One set of menus (Dec 28)

- **Every menu's rows are in `src/lib/menus/`:** a note's, a folder's or page's, a file's, a tag's, and a page's ⋯ menu. Each type of workspace passes what it can do, and a row with nothing to do isn't there. `MenuRows.svelte` and `PageMenu.svelte` draw them, and the phone app's cards take the same rows.
- **Notes and Block Tree get** Teleprompter and Print for a Block Tree's page, Duplicate in a note's ⋯ menu, and Duplicate and Move to Trash in All Notes, Bookmarks and a tag's list.
- **Markdown Files get** Duplicate, a Move to submenu and the page's table of contents in the ⋯ menu.
- **One word for each thing:** Move to Trash (never Delete, for what goes to the Trash), Export as Markdown, New Folder.
- **kit gap** A database in a page couldn't say Move to Trash. Patched (`DatabaseHandle.deleteWords`), item 242.
- Left out: Plain Text Mode outside Markdown Files (the others have no text file), Duplicate for a folder on disk, and Rename in All Notes in a Notes workspace (that list is read-only). A Block Tree's Move to… asks where, since a page can go inside any other. The rows Open, Copy and Hide in a Notes list are the views' own.
- `e2e/menus.spec.ts` reads each menu in every type.

### CRT Mode (Dec 28)

- **CRT Mode** shows the open page on an old monitor's glass, in every type of workspace: in the ⋯ menu, the command bar and with ⌥⇧⌘C. It's on or off for each page, and has one set of settings, in the monitor button on the page's bar and in Settings › CRT Mode. It and Paper Mode turn each other off. The page's own text stays under the glass, unseen, so editing is the editor's own. Without WebGL2 the page shows as a terminal with no glass.
- **One place for each part:** `CrtMode.svelte` goes beside the page in `NotePage`, `RowPage` and `BlockPage`, the button is in `PageMenu.svelte`, and `settings-list.ts` is the list both settings screens draw. A peek is a quick look, so it stays plain, as with Paper Mode.
- **Function keys at the foot of the glass:** F1 Commands, F2 Notes, F4 Plain Text, F10 Settings, which open on the glass. F8 (next phosphor) and F9 (key sounds) work but aren't shown. A Block Tree has no notes list, so no F2, and only a Markdown file has F4.
- **The shortcut isn't ⌥⌘C:** that is the editor's Code Block, which took it whenever the caret was in the text.
- **The display code is a copy of Phosphoric's** (`src/lib/crt/phosphoric/`, its commit in `COMMIT`). `node build/phosphoric-sync.mjs ../phosphoric` merges in a newer one and keeps Writer's changes; with `--diff` it prints them as a patch for Phosphoric.
- Fixed on the way: the mark behind a selected tab was drawn over its icon (the icon picker), print came out blank, and a renamed or moved file lost the mode.
- **kit gap** The kit has no way to say which page a menu, bar or tooltip belongs to, or to draw them somewhere else. `popups.ts` watches the places the kit draws them in and works it out from what was last pressed, item 243.
- Not in it: an embed, a PDF and an audio player are other documents or the browser's own, which can't be drawn, so they show as a frame with a name.

### The Notion version keeps what's inside a list (Dec 29)

- A block under a list item (a picture, quote, callout, code, equation, table) was read as the item's words, and saving that list put the words in Notion in the block's place. Each is read as a block now. The fix came from Phosphoric, whose Notion block has the same translation.
- Also kept when their block is edited: a list's letters or Roman numerals and its first number, a table as wide as the page, a video's color, an H4 toggle, a callout with no color, and the spaces a paragraph starts with. `:words:` typed in a note stay words and aren't made a custom emoji.
- Tests: `every-block.test.ts` edits, adds, deletes and moves every block of a page of every kind, and puts each of 34 kinds inside each of 12 that hold blocks. The code before this failed 128 of its 417 tests.
- Tried on a copy of that page in Notion, through the block's own save code: 45 edits, one save each, changed only what was edited, and opening the page sent nothing. One save of 178 blocks at once also made a link of a bare web address and dropped a space at the end of a line. Notion replaces some callouts and tables with new ones the first time they're edited, so a comment on the block itself may go; sending only the changed lines made no difference.
- Only the Notion version has this code. The three types of workspace store their own documents.
- CRT Mode follows a note to other devices in the Notion version, in the note's Writer Settings, and its settings are a row in Preferences. Both stayed in one browser before.

### CRT Mode takes Phosphoric's newer fixes (Dec 29)

Merged with `build/phosphoric-sync.mjs`, from `e1fc6f8` to `27ada8f`. New in Writer:

- A video on the glass has controls that can be seen: a click plays or pauses it, and the bar at its foot goes to a moment. The browser's own come back when the mode goes off. The power switch stops a video or a recording that's playing.
- A picture or a video that didn't load says so, in a frame three rows high.
- A picture that fills its frame is cropped, not squeezed, and keeps the place it was given in it. (Phosphoric crops to the middle.)
- An em dash is two letters wide in every font, so it can be told from a hyphen.
- The page stays where it's scrolled to when the font, the size or another setting changes.
- The case's buttons and the keyboard are silent once the monitor is switched off.

Different from Phosphoric's, in `screen/player.ts` and `screen/painter.ts`: the controls are put back when the mode goes off, a clip that never had controls gets none, a video that was playing goes on from the same moment when it's loaded again, and pictures that failed before the mode was on are noticed.

Left out: `kept.ts`, which gives a block the editor can only show an Open in Notion button and a video's still. That's for the Notion version, not CRT Mode, and it reads the block's name and address with `keptOf`, which isn't in Writer's `notion-text.ts` yet.

### One Notion translation for Writer and Phosphoric (Dec 29)

`notion/block/src/notion-text.ts` and `change.ts` are now the same files, byte for byte, as Phosphoric's (`notion/block/` there, at `c7bcb94`), ahead of a Notion module in the kit. What they do is what Writer's did: the comments no longer name an app, `NoteText` is `PageText`, and `keptOf` is new (what to call a block that can't be edited, and its address), which Writer doesn't use yet. Until they're in the kit, a change to one goes in the other too.

### One button for a hidden sidebar (Dec 29)

- With the sidebar hidden, Show sidebar is first in the notes list's header while the list is open, and first in the page's bar (the tab bar, with tabs) while it's shut. A Notes workspace showed two, one of them in the note's bar, and Markdown Files showed none.
- A hidden sidebar is never saved, and one that was opens. Only Focus Mode hides it, and what it put away was read once: closed in Focus Mode, then opened first in a window too narrow for the panes, the next wide window had no sidebar and nothing to say why.

### YouTube videos in the Notion version (Dec 29)

- A YouTube video in a note from Notion plays in the note, with its caption and Open on YouTube over it. It's drawn from the block as Notion wrote it (`notion/block/src/kept-media.svelte.ts`), so it goes back word for word.
- Notion lets a block frame only the addresses it asked for as `network.fetch` grants: `www.youtube-nocookie.com` for the player, `i.ytimg.com` for the still. It also opens a link only when the block has its address, so Open on YouTube needs `www.youtube.com`. Without them the browser reports it, and the note shows a card that says what to approve.
- Under CRT Mode's glass the player is taken out and a still takes its place.
- In Notion's frame there's no full screen, and YouTube's own Watch on YouTube can't open a tab, so the block has a button of its own.
- `src/lib/blocks/more-blocks.ts` is where a version of Writer adds blocks of its own. The web version adds none: it has no YouTube block in any type of workspace.

### PDFs in the Notion version (Dec 29)

- A PDF in a note from Notion is a card with its name (or caption) and Open. Browsers don't run their PDF viewer in Notion's frame. It goes back to Notion word for word.
- The card is the bar a PDF has in the other versions, now `src/lib/editor/EmbedBar.svelte`, which YouTube videos have too.
- Notion's addresses for files run out after an hour or so, so Open asks for a new one when the note's has. Notion's file storage (`prod-files-secure.s3.us-west-2.amazonaws.com`) is one of the block's addresses for this. Where Notion won't open the file, Open opens the note in Notion instead.

### Notes list: cut chips and joined previews (Dec 29)

- **kit bug**, fixed in the kit since our copy: a list row's chips were each held to half of a line only as wide as the chips, so a folder's name longer than the tag beside it was cut with room to spare. `parasol/views/src/list/List.svelte` has the kit's rule for cards (`.dv-item.card .dv-line { flex: 1 }`). Markdown Files draws its own chips and never cut them; a Block Tree has no notes list.
- **kit bug**: `previewText` (`parasol/editor/src/ui/preview-json.ts`) put no space after a block that holds its words itself, such as one the editor keeps but can't show, so it ran into the next. It also showed such a block's address when that's all it has. `ownText` there now gives the file's name in the address, or nothing, and search reads the same. The word count never took these blocks in.
- A PDF's Open sends what's typed before it opens the note in Notion, which may open it where Writer is.

### Opening a left pane ends Focus Mode (Dec 30)

- Opening the sidebar or the notes list ends Focus Mode, by button, key or a pick that shows one (a folder in the note's path, a tag, New Folder, Rename Folder). What was opened stays open, even if it was shut before, and the rest come back as they were. The side pane is about the note, so it opens and shuts in Focus Mode, and one left open stays open after it. The same in Markdown Files and Notes; a Block Tree has only the sidebar.
- **kit change** (`parasol/ui/src/components/writing/focus-window.svelte.ts`): `focusWindow` ends Focus mode when its sidebar leaves `hidden`. Before, the sidebar could be open with Focus mode still on. The notes list is the app's, so `App.svelte` does the same for it.
- Resizing across the compact breakpoint used to bring the sidebar and the side pane back with Focus Mode still on. They stay away now, and come back to suit the window's new width.
- New Note stays in Focus Mode. In a Notes workspace the shut list still adds the note, and the note's own title takes the caret (`blockTree.nameAsk`), since the row it's usually named in can't be seen.

### Notion's text comes from the kit (Dec 30)

- **kit change**: `parasol/editor/src/notion/` (`@parasolui/editor/notion`) is the kit's new Notion module, copied from kit main `c2478f9b`, with its guide example, tests and package export. The rest of `parasol/` is still from the commit in `parasol/kit-commit.txt`. It replaces `notion-text.ts` and `change.ts` in the Notion version. Notes there have footnotes, which the kit leaves off, so `note-texts.ts` asks for them.
- It fixes text the old copy saved wrong: a backslash at the end of bold text or inline code, a tag in bold inline code, `]` in linked inline code, `|` in a table's inline code, `!` before a link, merged table cells, and column widths that drifted.
- A save Notion refused, whose second try failed too (offline, say), left the note with Notion's newer text but the older `rev`. The next save then deleted what had been added in Notion. The newer text now has a `rev` of its own, so the next save is joined with it (`note-texts.test.ts`).
- The first words typed in a page that was empty here replaced the whole page, so text added to it in Notion since was erased. The page is read again before all of it is replaced, and joined if it changed.
- **kit bug**, reported: `openNotionPage` in the kit's guide has both of these.
- Only the Notion version reads Notion's text, so Markdown Files, Notes and Block Tree on the web are as they were.
