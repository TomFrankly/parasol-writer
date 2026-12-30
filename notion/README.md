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
  option of the database's Folder property, or a page of a related database, and so are tags.
- `layout.ts` says which of those it is. `plan.mjs` works it out from the person's databases, `deploy.mjs` passes it
  to the build as `WRITER_LAYOUT`, and `src/index.ts` declares the data sources to match.
- `related.ts` is between the databases as they are (`Tables`: `sdk.ts`, or `fake.ts`) and the vault, which knows a
  note's one folder and its tags. The SDK replaces a relation whole, so it writes back what Writer doesn't show, and
  refuses when Notion gave only part of the list.
- `every-row.ts` reads past Notion's 999 rows a query, by when notes were made. (The tags and folders databases are
  one query each, so 999 at most.)
- `note-texts.ts` and `notion-text.ts` turn Notion's Markdown into the editor's document and back. A save sends
  only the blocks that changed, blocks Writer has no match for go back word for word, and a note changed in
  both places is joined.
- `notion-text.ts` and `change.ts` are the same files as [Phosphoric](https://github.com/TomFrankly/phosphoric)'s. A
  change to either goes in both apps.
- `kept-media.svelte.ts` plays YouTube videos in the note. The block stays one that's kept word for word, and only what
  is drawn changes. A PDF is a card in the same way. Notion opens only the addresses in `src/index.ts`. Its
  file storage is one, so a PDF's Open opens the file. Without it, or for files kept in another region, the note opens in Notion. Under CRT Mode's glass, or when Notion hasn't approved the player's address, it's a card that opens YouTube.
- `every-block.md` is a page of every kind of block, in and under each other, as Notion wrote it. `every-block.test.ts`
  edits, adds, deletes and moves each block of it in turn, and fails if anything else changes. What a block says that the
  editor has no place for (`more` in `notion-text.ts`: a list's letters, a table's width) is put back when it's written.
- Rows come through the custom blocks SDK (`sdk.ts`). A note's text, icon, cover, uploads and Trash go through
  the public API (`bodies.ts`), with an internal connection's token kept in that browser only.
- `note-settings.ts` keeps a note's own settings (Paper Mode, Hemingway Mode, CRT Mode, its text and background) in its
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
  changing `grants`. If it says the iframe reloaded, choose Retry: Vite does that on a first run.
- `writer-notion-shell-related`, http://localhost:9874: the same over notes related to a Tags database, with some
  tags as folders. `WRITER_LAYOUT` does this for `npm run notion:dev` too.
- `npm run notion:check`: types. Needs `npm run notion:install`.

## Deploying

`deploy.mjs` does it all. It runs `pack.mjs`, which makes `deploy/`: a Worker with the page already built, since
Notion's build can't see `src/` or `parasol/`. A property or data source added to `src/index.ts` goes in
`plan.mjs` too, which says what to make and bind.

Notion's packages are pinned. Before moving one, read what changed, and don't run `ntn update`.
