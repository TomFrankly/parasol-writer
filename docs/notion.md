# Writer in your Notion

You can run Writer inside Notion, as a full page that works on one of your Notion databases. Each note is a page in that database, so you can open the same note in Notion whenever you want. It's the same app, built from the same code, as a [custom block](https://developers.notion.com/custom-blocks/quickstart).

The setup is one command, plus a few clicks in Notion. If you use a coding agent, it can do most of this for you. Open this repo in it and say:

> Put Parasol Writer in my Notion, following docs/notion.md. The page to use is <link to a Notion page>.

If you already keep notes in Notion, add: *Use my notes database, <link>. Look at what it's related to, show me the plan, and ask before you change anything.*

## What you need

- Node 24 or later.
- A Notion workspace where Workers and custom blocks are on. The setup checks this first, and a workspace owner can turn them on.
- A Notion page for the databases to go in.

## Set it up

Steps 2 and 4 are for a person: they sign in and handle a token. **Agents: stop there and ask. Never ask for the token in chat, and never put it in a file.**

1. Get the code, then install Writer and Notion's tools. The tools are pinned to the versions this was made with.

   ```sh
   git clone https://github.com/TomFrankly/parasol-writer.git
   cd parasol-writer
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

   Add `--dry-run` to see what it would make and change, and stop there. If a step fails, run the same command again, and it goes on from there.

   To use databases you already have, or to keep folders and tags in databases of their own, see [Your own databases](#your-own-databases) first.

4. Make the connection Writer reads and saves your notes' text with. A custom block can only reach a page's name and properties by itself.
   1. In Notion's [Developer portal](https://app.notion.com/developers/connections), select **New connection**, and let it read, update and insert content.
   2. In its **Content access** tab, give it your notes database and nothing else. Folders and tags don't need it, even in databases of their own.
   3. Open Writer's page in Notion, approve the addresses it asks for, and paste the connection's token there. It stays in that browser, so you paste it once on each device.

When you open Writer's page now, you'll see your notes in the list. Make one, and it shows up as a page in your Notes database.

The addresses are `api.notion.com` (your notes' text), `www.youtube-nocookie.com`, `i.ytimg.com` and `www.youtube.com` (YouTube videos in your notes), `prod-files-secure.s3.us-west-2.amazonaws.com` (Notion's file storage, to open PDFs) and three of Wikimedia's (covers and paper backgrounds). If Notion won't let you approve them, a workspace owner can, in **Settings › Workers › Workspace-approved domains**.

## Your own databases

Add `--dry-run` to any of these first. It lists what Writer would use, add and make.

### A notes database you already have

```sh
npm run notion:deploy -- --page <link> --notes <link to the database>
```

Writer uses its title, and looks for:

- **Tags:** a Multi-select or Relation property named Tags or Tag.
- **Folders:** a Select or Relation property named Folder, Folders or Notebook.

If yours have other names, say which with `--tags-property "Topics"` and `--folders-property "Area"`. Whatever is missing is added: Folder, Tags, Writer Settings, and Created (a Created time property, if there's none). Nothing is renamed or removed, and your other properties stay as they are.

Every page in the database is a note in Writer. Pages with no folder are under No Folder. If there's an Archived checkbox, pages that have it checked aren't shown.

### Folders and tags in databases of their own

A folder or tag can be a page in a related database, not an option of a property. To have those made for you:

```sh
npm run notion:deploy -- --page <link> --tags new --folders new
```

Use one of the two to do it for tags or folders only. To use a database you have, give its link: `--tags <link>`. When your notes are already related to it, `--notes` finds it by itself.

- A folder or tag you make in Writer is a new page in its database, and renaming one renames its page.
- Folders can be inside folders when their database is related to itself, by a property named Parent, Parent Folder, Parent Tag or Parent item. Any other name: `--parent-property "Inside"`.
- What a note is related to and Writer doesn't show stays related.
- Deleting a tag in Writer takes it off notes but keeps its page: delete that in Notion. Deleting a folder for good moves its notes to Notion's Trash, and archives its page.
- Properties you have aren't converted. If your notes have a Tags Multi-select and you want related tags, rename it, or name the new one with `--tags-property`.

### One database for both, as in Ultimate Brain

In [Ultimate Brain](https://thomasjfrank.com/docs/ultimate-brain/databases/), notes are related to one Tags database, where a Type says what each tag is: an Area, a Resource or an Entity. Writer can show some Types as folders and the rest as tags:

```sh
npm run notion:deploy -- --page <link> --notes <link to Notes> --folder-types "Area" --tag-type "Resource"
```

Areas are now folders, nested by Parent Tag, and Resources and Entities are tags. A folder made in Writer is a new Area, and a tag is a new Resource. A note in two Areas is in the first one's folder and has the other as a tag. Without `--folder-types`, every tag is a tag, and folders are a new Folder property.

It works for any tags database that has a Select property named Type.

## Update it

Get the newest Writer, then:

```sh
npm install
npm run notion:deploy
```

It remembers your choices, so you don't give the options again. `notion/.notion.json` has them, with which databases, Worker and page are yours. It's git-ignored. Without it, the next deploy makes new ones.

## The databases

These are the ones it makes. **Notes** has these properties. You can add others: Writer leaves them alone.

| Property | Type | What it's for |
| - | - | - |
| Name | Title | The note's title |
| Folder | Select, or Relation | Each option, or related page, is a folder |
| Tags | Multi-select, or Relation | The note's tags |
| Writer Settings | Text | The note's own settings, such as Paper Mode. Leave it to Writer, and hide it if you like |
| Created | Created time | Lets Writer read more notes than the 999 Notion gives at once |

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
