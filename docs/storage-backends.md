# Storage backends

Writer keeps notes in **roots**. A root is a folder the person picked, the browser's private storage, or a private window's memory. Each root has a `fs` that implements `RootFS` (`src/lib/fs/types.ts`). The workspace (`src/lib/workspace/workspace.svelte.ts`) talks only to that interface, so a new place to keep notes, such as a server or a database, is a new `RootFS`.

| Kind | Backend | Where |
| --- | --- | --- |
| `folder` | `HandleFS` over a picked folder (File System Access) | `src/lib/fs/handle-fs.ts` |
| `private` | `HandleFS` over the browser's private storage (OPFS) | `src/lib/fs/handle-fs.ts` |
| `session` | `MemoryFS`, gone when the window closes | `src/lib/fs/memory-fs.ts` |

## The contract

Paths are relative to the root. They use `/` with no leading slash, and `""` is the root itself.

- `list(path, { times })` returns what is directly in a folder, in any order. With `times`, each file also carries its modified time. A backend may always include times, or never.
- `read` and `write` work on whole text files. `write` makes the parent folders. It must never leave a half-written file, so write to a temporary place and swap it in.
- `readBytes` and `writeBytes` keep bytes exactly as they are. Pictures and attachments use them.
- `stat` returns `null` for nothing, and `{ kind: 'directory' }` for `""`.
- `rename(from, to)` moves a file or a folder with everything in it, and fails if `to` exists.
- `remove(path, { recursive })` removes a file or an empty folder. It removes a full folder only with `recursive`, and never removes the root.
- Modified times are milliseconds and only go forward. Writer decides a note changed by comparing them.

`src/lib/fs/contract.ts` has these rules as plain checks (`ROOT_FS_CONTRACT`). Each check gets an empty root and throws when the backend breaks a rule. `contract.test.ts` runs them against `MemoryFS`. Run them against a new backend too: add it to that `describe.each`, or call the checks from a browser test when the backend needs a browser.

## Batch calls, for backends where every call is a round trip

A rescan walks every folder. After a file action, and when the window comes back, the index checks each note's time. On a disk that takes milliseconds. On a server, 500 notes in 40 folders would mean hundreds of requests. Two optional methods avoid that:

- `snapshot(path)` returns every file and folder under `path`, at any depth, with each one's kind, modified time and size, in one call. For a database that's one query. With it, a rescan is one call, and the times come with it, so no note is stat'ed one at a time.
- `readMany(paths)` returns many notes' text in one call. A path that can't be read is left out of the result.

Leave both out when a walk costs the same, as on a disk. `MemoryFS` has them, and `new MemoryFS(files, { batch: false })` leaves them out, so the workspace tests (`workspace.test.ts`, "Reading the disk") cover both paths. They also count backend calls, which must stay the same however many notes there are.

## Adding a backend

1. Write the `RootFS` and run the contract checks against it.
2. Add its kind to `Root['kind']` (`workspace.svelte.ts`). If it should come back after a reload, also add it to `SavedRoot['kind']` (`src/lib/fs/handles-db.ts`) with whatever it needs to reconnect. Never store secrets there.
3. Add a `case` for it in `rootFrom` (`src/lib/workspace/roots.ts`). The switch is exhaustive, so TypeScript reports a kind that has no case. A kind this version doesn't know (saved by a newer version) opens locked and doesn't break the others.
4. Add an `open…` function like `openSession` that makes the root, saves it with `saveRoot` if it should be kept, then calls `ws.addRoot`, `ws.refresh(root.id)` and `ws.pickFolder`.

## What Writer keeps in a root

Everything the app keeps for itself is in the root's hidden `.parasol/` folder, written through the same `RootFS`, so a backend needs nothing extra for it:

- `.parasol/trash/<time>/<path>` holds deleted notes and folders for 30 days, with a `<time>.json` beside each that says where it came from.
- `.parasol/revisions/<note path>/` holds earlier copies of a note.
- `.parasol/created.json` stores each note's Created date when its front matter has none.

Rescans skip hidden folders (names starting with `.`). A `snapshot` may include or leave out `.parasol/`.

**Attachments.** Pictures and files dropped into a note are saved in an `attachments/` folder beside the note, with `writeBytes`, and linked by a relative path. A backend that keeps bytes elsewhere (an object store) still has to show them at that path through `readBytes` and `stat`. For example, keep the bytes in the object store and the path in the database. Files are checked before they are written (`src/lib/files/take.ts`), and the bytes are checked again each time they are shown (`src/lib/files/show.ts`), whatever the backend.
