# Contributing

Thanks for helping. Parasol Writer is the demo app for [Parasol UI](https://github.com/TomFrankly/parasolui),
so changes should keep it a clear example of building on the kit.

1. You need Node 24 or later. Run `npm install`, then `npm run dev` and open http://localhost:5410.
2. Before you open a pull request, run the checks and fix what they report:
   ```sh
   npm run check
   npm run check:design
   npm test
   npm run build
   ```
3. Keep UI text in US English and use the names other apps use for things.
4. Make each change for every type of workspace it makes sense in, from shared code (see below).
5. `npm test` also checks the Notion version (`notion/`). If one of its tests fails after a change to Writer,
   [notion/README.md](notion/README.md) says what to do.
6. The kit's packages are copied into `parasol/`. Change them only to fix a kit bug, and note the change
   in `docs/build-log.md` so it can go back into the kit.

## One UI for every type of workspace

Markdown Files, Notes and Block Tree store their data in different ways. What people see and use should be the same
code wherever it can be, with each type of workspace giving it its own data.

Before you change anything a person sees or does, even when the request names one type of workspace:

1. **Check all three.** Find where each type has the same thing, and on a phone too. The Notion version (`notion/`)
   builds on Notes, so it gets what Notes gets.

   | | Markdown Files | Notes | Block Tree |
   | --- | --- | --- | --- |
   | Sidebar | `FolderNav.svelte` | `blocks/PageTree.svelte` | `blocks/PageTree.svelte` |
   | Notes list | `NotesPane.svelte`, `NotesGallery.svelte`, `NotesTable.svelte` | `blocks/NotesListPane.svelte` | none |
   | Page | `NotePage.svelte` | `blocks/RowPage.svelte` | `blocks/BlockPage.svelte` |

2. **Change every type that has it.** Leave one out only when it doesn't have the thing (a Block Tree has no notes
   list) or its data can't do it. Say which you left out, and why, in the pull request.
3. **Share the code.** Put the look and the behavior in one component or module, and pass in what differs:
   `ViewOptions.svelte` takes a `control`, and `icons.svelte.ts` works out the color for every tile and chip. If two copies exist
   already, join them as part of the change when that's small. When it isn't, make both match and note the copy in
   `docs/build-log.md`.
4. **Test every type.** Run one test over each type it applies to, as `e2e/focus-reload.spec.ts` does.

By contributing you agree that your contribution is licensed under the MIT license.
