# Parasol Writer

A Markdown notes app built on [Parasol UI](https://github.com/TomFrankly/parasolui). Your notes stay plain
`.md` files in folders you pick, so any other editor, Git or a sync service can work with them too.
Parasol Writer never uploads them anywhere.

It's an installable web app. In Chrome and Edge it opens real folders on your computer. In Safari and
Firefox, which can't open folders, it keeps notes in the browser's private storage, with import and export.

Use it at https://parasol-writer.thomasjfrank.com.

## Run it

You need Node 24 or later.

```sh
npm install
cp .env.example .env.local   # optional: only if you need to change a setting in it
npm run dev
```

Open http://localhost:5410.

## Checks

```sh
npm run check         # svelte-check over the app and the kit's source in parasol/
npm run check:design  # parasol-check, the kit's design rules
npm test              # unit tests (Markdown round trips, undo, revisions)
npm run test:e2e      # the app in a headless browser
npm run build
```

## Deploy

It's a static app, served by a Cloudflare Worker with no code of its own (`wrangler.jsonc`):

```sh
npm run deploy   # builds, then `wrangler deploy` (needs Wrangler, signed in to the account)
```

For a copy only you can open, behind Cloudflare Access: [Your own private copy](docs/private-copy.md).

## Put it in Notion

Writer also runs inside Notion, as a full page over a Notion database of notes: a new one, or one you have, with its
tags database if it's related to one. You can ask your coding agent to set it up: see [Writer in your Notion](docs/notion.md).

## How it's put together

- `src/`: the app.
- `server/`: the Worker behind a private copy.
- `notion/`: what makes it a Notion custom block ([how](notion/README.md)).
- `parasol/`: a copy of the Parasol UI packages it uses, from the kit commit in `parasol/kit-commit.txt`.
  See the kit's Quick start, "Make your app".
- `docs/build-log.md`: how the app was built, step by step, with every snag.

### Where your data goes

- Notes: `.md` files in the folders you add. Pictures you paste go in an `attachments` folder next to the note.
- Each folder gets a hidden `.parasol/` folder the first time Writer needs one: deleted notes
  (`.parasol/trash/`, emptied after 30 days) and revisions (`.parasol/revisions/`). If you keep notes in
  Git, add `.parasol/` to your own `.gitignore`.
- App preferences and the Edit history list: this browser's storage.

## License

MIT. See [LICENSE](LICENSE).
