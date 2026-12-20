# Automatic backups

A Notes or Block Tree workspace is a SQLite database in the browser's own storage. The browser owns
that storage and can clear it (cleared site data, storage pressure, a new profile, Safari's rule for
sites that aren't installed). Automatic backups put a second copy in a folder the person owns.

A Markdown Files workspace is already files in the person's folders and isn't backed up here.

## Using it

Settings › Backups › Choose Folder. After that:

- A workspace that changed is backed up when its last backup is 15 minutes old, and when the window
  is left with changes more than two minutes old.
- Back Up Now writes one at once. A manual backup is never thinned out.
- Restore lists every backup in the folder. One opens as a new workspace beside the others.

After losing the browser's data, choose the same folder again and restore from the list.

Chrome and Edge only: other browsers can't write to a folder the person picks, and get Download
Backup. The phone app doesn't back up to a folder yet.

## What is in the folder

```
Journal (1a2b3c4d)/                         one folder per workspace, by its vault's id
  snapshots/2026-12-20 11.30.05.parasol     the database, without its media
  snapshots/2026-12-20 11.30.05.json        when, which vault, the snapshot's SHA-256, the media it needs
  media/<sha-256>.png                       each image, recording or file, once
```

A snapshot is a whole database, so any one restores without the others. Only media is shared
between snapshots, which is what keeps a hundred of them small.

Media leaves a snapshot in two ways (`src/lib/backup/snapshot.ts`):

- **Files kept as bytes** (a recording, an attachment): the row's bytes go, and the snapshot's
  `backup_media` table says which row had which hash.
- **Images kept in a page's text** as `data:` addresses, as the editor keeps them: the address
  keeps its start and its bytes become `parasol-media:<hash>`. `backup_inline` lists the hashes.
  An image under a kilobyte stays in the text.

Restore puts both back, checking each file against its hash, and the restored workspace is the same
as the one that was backed up. A file the folder no longer has is counted and reported.

Download Backup (the workspace switcher, or the command) is still one file with everything inside.

## Which backups are kept

`src/lib/backup/ladder.ts`:

| Age | Kept |
|---|---|
| Last hour | All |
| 1 to 24 hours | The last of each hour |
| 1 to 30 days | The last of each day |
| 30 days to a year | The last of each week |
| Over a year | The last of each year |

The buckets are the calendar's, so once an hour, day or week is over, which backup it keeps never
changes. The newest backup and every manual one are always kept. A year of backups every 15
minutes comes to about 100 files. Media no remaining snapshot needs is removed.

## How it is safe

- The snapshot is copied without a pause, so it is of one moment (`strippedCopy`).
- Media is written before the snapshot that needs it.
- Each snapshot is read back from disk and checked against its SHA-256 before it counts.
- Nothing is written when the database is the same as the last snapshot.
- Only the vault's main tab backs up, so two tabs never write the same folder.
- If a snapshot's note can't be read, no media is removed.

## Not done yet

- The phone app: needs a native writer to the app's Documents folder.
- A warning in the workspace switcher when a workspace has never been backed up.
- The browser asking for permission again after a restart shows only in Settings › Backups.
- Each session works out every file's hash once; a workspace with hours of audio takes a moment.
