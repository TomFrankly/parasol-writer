# Writer in your Notion

Writer can run inside Notion as a full page, over a Notion database of notes. It's the same app, built from the same code, as a [custom block](https://developers.notion.com/custom-blocks/quickstart). A note is a page in the database, so you can open it in Notion as well.

You can ask a coding agent to set it up. Open this repo in it and say:

> Put Parasol Writer in my Notion, following docs/notion.md. The page to use is <link to a Notion page>.

## What you need

- Node 24 or later.
- A Notion workspace where Workers and custom blocks are on. The setup checks this first, and a workspace owner can turn them on.
- An empty Notion page for the databases to go in.

## Set it up

Steps 2 and 4 are for a person: they sign in and handle a token. **Agents: stop there and ask. Never ask for the token in chat, and never put it in a file.**

1. Install Writer, and Notion's tools (pinned to the versions this was made with):

   ```sh
   npm install
   npm run notion:install
   ```

2. Sign in to Notion's command line. It opens a browser:

   ```sh
   notion/node_modules/.bin/ntn login
   ```

3. Build Writer and publish it. This makes a Notes and a Preferences database in the page you give it, then a page with Writer on it (a private one of yours, which you can move):

   ```sh
   npm run notion:deploy -- --page <link to the page>
   ```

   Add `--dry-run` to see what it would make. To use a notes database you already have, add `--notes <link>`: Writer adds the properties it's missing. If a step fails, run the same command again, and it goes on from there.

4. Make the connection Writer reads and saves your notes' text with. A custom block can only reach a page's name and properties by itself.
   1. In Notion's [Developer portal](https://app.notion.com/developers/connections), select **New connection**, and let it read, update and insert content.
   2. In its **Content access** tab, give it the Notes database and nothing else.
   3. Open Writer's page in Notion, approve the addresses it asks for, and paste the connection's token there. It stays in that browser, so you paste it once on each device.

The addresses are `api.notion.com` (your notes' text) and three of Wikimedia's (covers and paper backgrounds). If Notion won't let you approve them, a workspace owner can, in **Settings › Workers › Workspace-approved domains**.

## Update it

Get the newest Writer, then:

```sh
npm install
npm run notion:deploy
```

`notion/.notion.json` says which databases, Worker and page are yours. It's git-ignored. Without it, the next deploy makes new ones.

## The databases

**Notes** has these properties. You can add others: Writer leaves them alone.

| Property | Type | What it's for |
| - | - | - |
| Name | Title | The note's title |
| Folder | Select | Each option is a folder |
| Tags | Multi-select | The note's tags |
| Writer Settings | Text | The note's own settings, such as Paper Mode. Leave it to Writer, and hide it if you like |

**Preferences** has a row for each of Writer's settings, so they're the same on every device.

## Who can see what

Writer's page shows what the person looking at it can see in Notion. A note's text comes through the connection's token instead, so anyone you give the token to can read and change every note in the database.

## What's different from Writer elsewhere

- Notion keeps each page's history and Trash, so Writer's own page history isn't there.
- Workspaces, backups, accounts and sync, import, Plain Text Mode and working offline are left out.
- Your browser checks spelling, not Writer.
- Export copies the note as Markdown, because Notion doesn't let a block download files.
- It works as a full page only, not as a block among others.

How it's built, and how to change it: [notion/README.md](../notion/README.md).
