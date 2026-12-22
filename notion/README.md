# Writer in Notion

Writer's own app (`src/App.svelte`) as a full-page Notion custom block, over one Notion database of notes.
To put it in your Notion, see [docs/notion.md](../docs/notion.md). This is about the code.

Writer's own code (`src/`, `parasol/`) doesn't know about any of this. The build swaps a few of its modules
as they're imported (`block/swaps.ts`).

## When you change Writer

`npm test` runs this folder's tests too. `block/src/keeps-up.test.ts` fails when Writer:

- moves or renames a module that's swapped here, or asks one for something its stand-in doesn't have,
- makes a call to its vault that `NotionVault` doesn't answer.

Two things the tests can't see: a setting kept under a new storage key isn't saved to Notion until it's in
`SETTINGS` (`settings-sync.ts`), and Notion only takes some kinds of file, so audio has to go in the code
(`swaps/sounds.ts`).

## How it fits

- `block/src/notion-vault.ts` answers the calls Writer makes to its SQLite vault (`openVault`). A folder is an
  option of the database's Folder property, and tags are its Tags property.
- `note-texts.ts` and `notion-text.ts` turn Notion's Markdown into the editor's document and back. A save sends
  only the blocks that changed, blocks Writer has no match for go back word for word, and a note changed in
  both places is joined.
- Rows come through the custom blocks SDK (`sdk.ts`). A note's text, icon, cover, uploads and Trash go through
  the public API (`bodies.ts`), with an internal connection's token kept in that browser only.
- `note-settings.ts` keeps a note's own settings (Paper Mode, Hemingway Mode, its text and background) in its
  Writer Settings property. `settings-sync.ts` keeps the app's settings, folder order, views and cover framing
  in the Preferences database. Both know that Notion may answer with an older value just after a save.
- `cache.ts` keeps the last visit's notes, so the next one opens at once.
- `frame.ts` does what Notion's frame doesn't allow another way: outside links, forms, downloads.
- `swaps/` is what's left out or replaced: workspaces, backups, accounts, version history, Plain Text Mode,
  the offline copy, and Writer's spell check (it needs a worker, which Notion doesn't allow).

## Running it

- `npm run notion:dev`, http://localhost:5425: made-up notes, kept until a reload. Needs nothing from Notion.
- The `writer-notion-shell` preview (`.claude/launch.json`), http://localhost:9873: Notion's dev shell, with its
  sandbox and the rows in `data/`. Set Layout to Page, and use `stand-in` as the token. Restart it after
  changing `grants`.
- `npm run notion:check`: types. Needs `npm run notion:install`.

## Deploying

`deploy.mjs` does it all. It runs `pack.mjs`, which makes `deploy/`: a Worker with the page already built, since
Notion's build can't see `src/` or `parasol/`. A property or data source added to `src/index.ts` goes in
`deploy.mjs` too, which makes it and binds it.

Notion's packages are pinned. Before moving one, read what changed, and don't run `ntn update`.
