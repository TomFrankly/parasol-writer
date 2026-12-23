# Parasol Writer

A notes app you can own all of. It's open source, it runs in your browser, and it's built on [Parasol UI](https://github.com/TomFrankly/parasolui).

**[Try it here](https://parasol-writer.thomasjfrank.com)**. You don't need an account.

![Parasol Writer with a note open in Paper Mode](public/brand/og.png)

## Three ways to keep notes

You pick one when you make a workspace, and you can have as many workspaces as you like.

| Workspace | What it is | Where your notes are |
| - | - | - |
| **Markdown Files** | Plain `.md` files, in folders you pick. Open them in Obsidian or any other app | Your own folders, in Chrome and Edge. Other browsers can't open folders, so there they're kept in the browser |
| **Notes** | Notes in folders, with tags | A database in your browser. It can [sync](docs/sync.md) |
| **Block Tree** | Pages inside pages, with databases, like Notion | A database in your browser |

⚠️ Anything kept in the browser can be lost if you clear your browsing data. Go to **Settings › Backups** to save copies to a folder, or use Markdown Files with a folder of your own.

## Make it yours

- **[Sync your notes with your own Cloudflare account](docs/sync.md).** Run a private copy that only you can open, and get your notes on all your devices.
- **[Put Writer in your Notion](docs/notion.md).** It runs as a full page in Notion, and your notes are pages in a Notion database.
- **[Build the iPhone app](docs/mobile-app.md).** It's the same app with native menus and sheets.

## Run it on your computer

You need Node 24 or later.

```sh
git clone https://github.com/TomFrankly/parasol-writer.git
cd parasol-writer
npm install
npm run dev
```

Then open http://localhost:5410. If you need to change a setting, copy `.env.example` to `.env.local` first.

To put your own public copy online, change the address in `wrangler.jsonc` to one of yours and run `npm run deploy`. It's a static site on a Cloudflare Worker, with no server code.

## Work on the code

```sh
npm run check         # svelte-check over the app and the kit's source in parasol/
npm run check:design  # parasol-check, the kit's design rules
npm test              # unit tests
npm run test:e2e      # the app in a headless browser
npm run build
```

- `src/` is the app.
- `server/` is the Worker behind a private copy.
- `notion/` makes it a Notion custom block ([how](notion/README.md)).
- `ios/` is the iPhone app's shell.
- `parasol/` is a copy of the Parasol UI packages it uses, from the kit commit in `parasol/kit-commit.txt`. See the kit's Quick start, "Make your app".
- `docs/build-log.md` is how the app was built, step by step, with every snag.

### Where your data goes

Nothing you write is uploaded unless you turn on sync, and then it goes to your own Cloudflare account.

- **Markdown Files:** images you paste go in an `attachments` folder beside the note. Each folder also gets a hidden `.parasol/` folder for deleted notes (kept for 30 days) and page history. If you keep your notes in Git, add `.parasol/` to your `.gitignore`.
- **Notes and Block Tree:** everything is in one SQLite database per workspace, in the browser's private storage. **Download Backup** saves it as a file.
- **Settings:** in this browser's storage.

## License

MIT. See [LICENSE](LICENSE).
