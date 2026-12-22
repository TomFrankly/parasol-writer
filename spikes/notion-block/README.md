# Writer in Notion

Writer's own app (`src/App.svelte`) as a full-page Notion custom block, over one Notion database of notes.
Nothing in Writer's `src/` or `parasol/` is changed: the build swaps a few modules as they're imported
(`SWAPS` in `block/vite.config.ts`), so a newer Writer comes in by merging its branch. If Writer renames
one of them, the build stops and says which.

## How it fits

- `block/src/notion-vault.ts` answers the calls Writer makes to its SQLite vault (`openVault`). A folder is an
  option of the database's Folder property, and tags are its Tags property.
- `note-texts.ts` and `notion-text.ts` turn Notion's Markdown into the editor's document and back. A save sends
  only the blocks that changed, blocks Writer has no match for go back word for word, and a note changed in
  both places is joined.
- Rows come through the custom blocks SDK (`sdk.ts`). A note's text, icon, cover, uploads and Trash go through
  the public API (`bodies.ts`), with an internal connection's token kept in that browser only.
- `settings-sync.ts` keeps Writer's settings, folder order, views and cover framing in the Preferences
  database (**Name**, **Value**). `cache.ts` keeps the last visit's notes, so the next one opens at once.
- `frame.ts` does what Notion's frame doesn't allow another way: outside links, forms, downloads.
- `swaps/` is what's left out or replaced: workspaces, backups, accounts, version history, Plain Text Mode,
  the offline copy, and Writer's spell check (it needs a worker; the browser's own is on instead).

## Running it

- `notion-block-test` preview, http://localhost:5425: stand-in notes, kept until a reload.
- `notion-block-shell` preview, http://localhost:9873: Notion's dev shell, with its sandbox and the rows in
  `data/`. Set Layout to Page, and use `stand-in` as the token. Restart it after changing `grants`.
- Tests: `npx vitest run --config spikes/notion-block/block/vitest.config.ts` (from the repo).
- Types: `npx svelte-check --tsconfig spikes/notion-block/tsconfig.json`.

## Deploying

- `npm run pack` makes `deploy/`, a Worker with the page already built (Notion's build can't see `parasol/` or
  `src/`). From in there: `../node_modules/.bin/ntn workers deploy --no-git`.
- A new data source also has to be bound to the page: `ntn workers customblocks make --key writerTest --target
  <page> --bindings …`, with every binding listed.
- Notion's packages are pinned to versions that were reviewed. Install with `npm install --ignore-scripts`, and
  don't run `ntn update`.
