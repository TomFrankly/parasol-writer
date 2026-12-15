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
