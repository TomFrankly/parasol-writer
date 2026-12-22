# Speed report: first round (December 2026)

Thomas found a few things slow when he first tried the live site: scrolling a note with a PDF, and
opening Settings the first time. This round measured every common interaction, before and after,
and fixed what lagged. The test setup is in `perf/README.md`.

## How it was measured

- The production build (`vite build` + `vite preview`), in headless Chrome (the installed Chrome,
  which has the PDF viewer), at 1440 × 900.
- Each interaction is timed in the page, from the key or pointer press to the frame after what it
  opens has drawn. 33 ms is two frames, which is as fast as anything can show. "Longest task" is
  the longest stretch the main thread was busy (over 50 ms is something a person can feel).
- A long note (48 paragraphs, 4 pictures, a 6-page PDF, a table and a code block) is seeded first.
- Two profiles: **fast** is this Mac (an M4) as it is. **Slow** adds a 4× slower CPU and a 12 Mbps
  network with 70 ms latency, roughly a mid-range laptop on ordinary Wi-Fi; it shows the costs a
  fast Mac hides.
- **First visit** rows use a fresh browser with no service worker cache, as on the live site the
  first time: the Welcome screen, then On This Device, then three seconds later the thing named.
- Each number is the median of 5 runs. Differences under about 15 ms are noise.

## Results: slow machine (4× CPU, 12 Mbps)

| Interaction (slow) | Before | After | Longest task before → after |
| --- | ---: | ---: | ---: |
| load: first visit, welcome screen | 1109 ms | 1106 ms | 0 → 0 ms |
| welcome: On This Device to the note | 333 ms | 348 ms | 77 → 78 ms |
| load: return visit, note shown | 416 ms | 429 ms | 0 → 0 ms |
| open long note (first) | 151 ms | 164 ms | 68 → 67 ms |
| long note: slowest frame in the 1.5 s after it opens | 33 ms | 50 ms | 0 → 53 ms |
| open Welcome | 64 ms | 68 ms | 0 → 0 ms |
| open long note (again) | 101 ms | 122 ms | 0 → 60 ms |
| scroll long note: slowest frame | 17 ms | 33 ms | 0 → 0 ms |
| scroll long note: 95th percentile frame | 17 ms | 17 ms | 0 → 0 ms |
| typing: key to frame | 32 ms | 32 ms | 0 → 0 ms |
| Settings (first) | 229 ms | 154 ms | 85 → 69 ms |
| Settings (again) | 90 ms | 83 ms | 56 → 0 ms |
| command bar (first) | 151 ms | 127 ms | 102 → 106 ms |
| command bar (again) | 86 ms | 65 ms | 0 → 0 ms |
| Theme picker (first) | 150 ms | 144 ms | 86 → 83 ms |
| Theme picker (again) | 92 ms | 88 ms | 75 → 72 ms |
| History tab (first) | 183 ms | 162 ms | 117 → 110 ms |
| icon picker (first) | 97 ms | 92 ms | 0 → 0 ms |
| Plain Text Mode (first) | 227 ms | 210 ms | 91 → 83 ms |
| New Note to title caret | 143 ms | 84 ms | 63 → 0 ms |
| first visit: Settings | 264 ms | 96 ms | 59 → 0 ms |
| first visit: History tab | 117 ms | 66 ms | 0 → 0 ms |
| first visit: Note Info tab | 136 ms | 82 ms | 51 → 0 ms |
| first visit: Plain Text Mode | 373 ms | 363 ms | 89 → 86 ms |

## Results: fast machine (this Mac)

| Interaction (fast) | Before | After | Longest task before → after |
| --- | ---: | ---: | ---: |
| load: first visit, welcome screen | 209 ms | 169 ms | 0 → 0 ms |
| welcome: On This Device to the note | 146 ms | 121 ms | 0 → 0 ms |
| load: return visit, note shown | 198 ms | 152 ms | 0 → 0 ms |
| open long note (first) | 52 ms | 56 ms | 0 → 0 ms |
| long note: slowest frame in the 1.5 s after it opens | 17 ms | 17 ms | 0 → 0 ms |
| open Welcome | 48 ms | 46 ms | 0 → 0 ms |
| open long note (again) | 63 ms | 50 ms | 0 → 0 ms |
| scroll long note: slowest frame | 33 ms | 17 ms | 0 → 0 ms |
| scroll long note: 95th percentile frame | 17 ms | 17 ms | 0 → 0 ms |
| typing: key to frame | 31 ms | 32 ms | 0 → 0 ms |
| Settings (first) | 62 ms | 53 ms | 0 → 0 ms |
| Settings (again) | 31 ms | 34 ms | 0 → 0 ms |
| command bar (first) | 55 ms | 63 ms | 0 → 0 ms |
| command bar (again) | 25 ms | 27 ms | 0 → 0 ms |
| Theme picker (first) | 46 ms | 62 ms | 0 → 0 ms |
| Theme picker (again) | 33 ms | 36 ms | 0 → 0 ms |
| History tab (first) | 65 ms | 80 ms | 0 → 0 ms |
| icon picker (first) | 150 ms | 147 ms | 60 → 64 ms |
| Plain Text Mode (first) | 68 ms | 73 ms | 0 → 0 ms |
| New Note to title caret | 81 ms | 64 ms | 0 → 0 ms |
| first visit: Settings | 49 ms | 45 ms | 0 → 0 ms |
| first visit: History tab | 48 ms | 47 ms | 0 → 0 ms |
| first visit: Note Info tab | 48 ms | 49 ms | 0 → 0 ms |
| first visit: Plain Text Mode | 72 ms | 73 ms | 0 → 0 ms |

## What changed

### Writer

1. **A PDF's viewer starts only when it comes near the screen** (`src/lib/editor/pdf-embeds.svelte.ts`).
   The browser's PDF viewer is slow to start (a process of its own, every page drawn). It used to
   start as soon as a note opened, wherever the PDF was. Now it starts when the PDF is within a
   screen of view, and the room it takes is kept meanwhile, so nothing moves when it arrives. Before,
   the page had the viewer's 4 frames the moment the note opened; now it has them only once you
   scroll near (`perf/pdf.perf.ts`). This was the slow scrolling Thomas felt: on the fast machine the
   slowest frame scrolling the note went from 33 to 17 ms. On the slow machine the viewer now starts
   during the scroll, which shows there as one 33 ms frame.
2. **The parts that load on first use load ahead** (`src/lib/warm-up.ts`). Settings, Note Info,
   Edit History, the icon set, Paper and Plain Text Mode are each their own download. They used to
   load when first opened, which on the live site meant waiting on the network. Now they load one at
   a time, a moment after the first note has drawn, while the browser is idle. On a first visit,
   Settings went from 264 to 96 ms on the slow machine, Edit History from 117 to 66 ms and Note
   Info from 136 to 82 ms. Not from the Welcome screen (running a part takes the main thread for a
   moment, and the first click there shouldn't wait), not in dev, and not with Data Saver on.
3. **The service worker installs after the first note has drawn** (the kit's `offline.start()`).
   Installing caches the whole app (about 8.8 MB), which shouldn't share the network with the first
   visit.

4. **A file action or coming back to the window no longer rereads the whole workspace**
   (`src/lib/workspace/workspace.svelte.ts`, `src/lib/fs/`). Found by a QA pass (the Notion task
   "Add batch methods to RootFS so remote backends (D1) stay fast"); measured by `perf/typing.perf.ts`
   in a workspace of 40 folders and 500 notes. Typing was never the problem: a save updates its own
   note's row and reads nothing else (5 saves, 4 folder listings). But every file action (New Note,
   rename, move, delete) and every return to the window listed every folder, checked every note's
   time one path at a time, and rebuilt every note and folder object, so the whole folder tree and
   notes list redrew. Now:
   - after a file action only the notes Writer hasn't read yet are read; the rest it already knows;
   - coming back reads each folder's file times in the same pass that lists it (`list(path, { times: true })`,
     one call a folder), instead of finding each file by its path;
   - what's still there keeps its object, and a list that comes back the same isn't set again, so the
     tree and the list redraw only what changed (tags were compared as arrays by identity, so every
     note counted as changed on every pass);
   - focus and visibilitychange, which both fire on coming back, make one rescan.

   | 500 notes, 40 folders (this Mac, median of 4) | Before | After |
   | --- | ---: | ---: |
   | New Note: storage calls | 1,602 | 98 |
   | New Note: until the list settles | 943 ms | 118 ms |
   | Coming back to the window: storage calls | 1,590 | 585 |
   | Coming back: until the list settles | 971 ms | 111 ms |

   The remaining calls on coming back are one `getFile` per note, which is what the browser's file
   API needs to see a file's time. A remote backend can return a folder's times with its listing
   (the `times` option), which is the batch method the Notion task asks for.

### Kit (patched in the copy in `parasol/`)

5. **Dialogs skip Bits UI's scroll lock while a full-window shell holds the page**
   (`parasol/ui/src/root-hold.ts`, new; `desktop/DesktopShell.svelte`; `components/dialog/dialog-content.svelte`,
   `dialog-card-content.svelte`; `desktop/CommandPalette.svelte`). Bits' lock measures the page (a
   full layout, just as the dialog has been added) and restyles `<body>`, so every element in the app
   is styled again. With `fill="window"` the page can't scroll anyway (rule 95), so the lock did
   nothing but cost. The command bar's second open went from 86 to 65 ms on the slow machine, Settings'
   from 90 to 83. A dialog that sets `preventScroll` itself still gets its choice.
6. **ListPane no longer reads `scrollTop` from the page after rows change** (`desktop/ListPane.svelte`).
   Bringing the picked row into view read the scroller's `scrollTop` just after a row was added
   (New Note), which made the browser lay out the whole page there and then. It uses the position
   its scroll events already keep.
7. **ListRow measures its title only in its resize observer** (`desktop/ListRow.svelte`). Each row
   also measured as it mounted, which forced a layout per row as a list drew. The observer's first
   call comes before the first paint, so nothing shows unmeasured.

6 and 7 together took New Note from 143 to 84 ms on the slow machine (81 to 64 ms on the fast one),
with its longest task from 63 ms to none.

## What's left

- **Plain Text Mode's first open** (about 210 ms slow, 73 ms fast) is CodeMirror building its editor.
  Loading it ahead helps only the download. It's the cost of the editor itself.
- **The icon picker's first open** (147 ms on the fast machine, a 60 ms task) is the kit's
  `source-browser/source-grid.svelte` working out the layout of about 1,600 icons. A kit follow-up:
  lay out only the rows in view first.
- **The command bar's and theme picker's first open** (about 130 to 150 ms slow, 50 to 60 ms fast) are
  their code running for the first time (the browser compiles functions on first use) and the first
  layout of their rows. Second opens are about half that.
- **The first visit's download**: the app's main script is 2.3 MB (742 KB compressed), all of it
  loaded before the Welcome screen shows (1.1 s on the slow network, 170 ms here). Two kit
  entry points defeat their own lazy loading: `@parasolui/ui/lightbox` and `@parasolui/ui/icon-picker`
  export the component that their loader also imports on demand, so the build puts it in the main
  script (Vite warns about both). A kit follow-up.
- **The warm-up's cost**: each part it loads takes the main thread for a moment (up to about 55 ms
  on the slow machine, about 15 ms on a fast one). It starts 1.5 s after the first note draws, with
  a pause between parts. In the tests that overlapped one note opening, which shows as a 53 ms task in
  "slowest frame in the 1.5 s after it opens".
