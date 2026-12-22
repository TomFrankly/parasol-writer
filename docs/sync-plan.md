# Sync and sign-in for database workspaces: the plan

Status: the sign-in is built and tried against a stand-in ([how to set it up](private-copy.md)), not yet against Cloudflare. Sync isn't built. Sign-in changed on Dec 22: Cloudflare Access, not a sign-in of our own (see Sign-in). Markdown workspaces never sync through Writer: their folders are files that other apps (Obsidian, iCloud Drive, Dropbox, git) already sync.

## What a person sees

1. A database workspace works with no account, as it does now.
2. The private copy asks for a sign-in as it opens (Cloudflare's page). In the phone app, **Sign In** in Settings takes the copy's address and opens the same page.
3. Once signed in, a database workspace has **Turn On Sync**. Its notes upload; a status shows beside the workspace name in the switcher: Synced, Syncing…, Offline, or a problem with a Fix button.
4. On another device, signing in lists the synced workspaces under **Workspaces on Your Account**. Picking one downloads it and opens it. Text comes first; pictures as they're shown.
5. Edits sync within a second or two while online, and whenever a device comes back online.
6. **Turn Off Sync** keeps the local copy and leaves the server's. **Delete from Account** removes the server's (after asking), and the local copy stays.
7. Signing out keeps every workspace on the device, unsynced, until the person removes it.

## How it works

```
Browser tab (main tab, per vault)        Cloudflare
┌──────────────────────────────┐       ┌──────────────────────────────────────┐
│ SQLite vault (worker, OPFS)  │       │ Worker: sign-in, routing, R2 uploads  │
│  entries, meta               │ HTTPS │                                      │
│  changes (outbox)            │◄─────►│ Durable Object per vault             │
│  sync_state (last change #)  │  WS   │  its own SQLite: entries, change log │
└──────────────────────────────┘       │ D1: accounts, sessions, vault list   │
                                       │ R2: attachment bytes, by hash        │
                                       └──────────────────────────────────────┘
```

- **One Durable Object per vault.** It has its own SQLite database, so it is the vault's single writer: changes are numbered in the order they arrive. It holds a WebSocket to each device that has the vault open and tells them about changes as they happen. No shared database limits.
- **D1 for accounts only:** users, passkeys, sessions, and which vaults each account has. Small, rarely written.
- **R2 for bytes.** Attachments are stored by content hash, so the same picture in two notes, or uploaded twice, is stored once. The vault keeps the path and the hash.
- **The main tab syncs.** The tab holding the vault's lock (Round 39) is the only one talking to the server. Other tabs already go through it.
- **The outbox.** Every local change also goes into a `changes` table in the same transaction: which entry (by id), what happened, and the new content. The sync loop sends the outbox in order and deletes what the server accepted. Because the outbox lives in the vault, nothing is lost when a tab closes mid-sync, and it survives a backup and restore.
- **Pulling.** The device asks "what changed since #N?" and applies the answer. The WebSocket only says "there's something new"; the pull does the work, so a missed message never loses a change.
- **Moves are one change.** Entries are keyed by id, not path, so renaming a folder with 500 notes is one change to one folder's row, and it replays cleanly against edits made elsewhere to the notes inside.

## Conflicts: the decision that shapes everything else

Two devices edit the same note while one is offline.

- **A · Last write wins, with the other version kept.** The later save wins the note. The earlier one is kept as a revision (Writer already has revisions), and the note shows "Edited on another device: compare". Cheap, easy to reason about, works with notes stored as Markdown text as they are now. Lost work is never silent, but it is a manual merge.
- **B · Merge edits (a CRDT, Loro or Yjs).** Edits to the same note from two devices merge character by character, like Google Docs offline. It's also the path to live collaboration. The vault stores CRDT updates beside each note's Markdown text, and the sync sends those. The editor's undo and the kit's fix-up plugins have to work with edits arriving from another device, so the kit needs a way for a vault to supply its sync plugin and undo history. Weeks more work, and it decides the storage format, so it must be chosen before sync is built.
- **Recommended: A first, built so B can follow.** The outbox, the change log and the ids work for both. Ship A; run the CRDT trial (a few days, Loro against Yjs on the kit's editor) beside it; if it holds up, switch database vaults' notes to B in a later version, with a migration. A real person syncing their own devices rarely edits one note in two places at once; collaboration is where B pays off.

## Who runs it, and Cloudflare's free plan

Writer's sync is not a hosted service. The deployed demo is local only; someone who wants sync deploys the Worker from the repository to their own Cloudflare account. So the server has to fit one person (or a household) on the Workers Free plan, and say plainly when it doesn't. Download Backup and Restore from Backup stay the way out of any workspace, synced or not.

Free plan limits, per account per day (they reset at 00:00 UTC; past one, that kind of request fails until then):

| | Free per day |
| --- | --- |
| Worker requests | 100,000 |
| Durable Object requests (each WebSocket message counts) | 100,000 |
| Durable Object awake time | 13,000 GB-s (about 28 hours at 128 MB) |
| Rows read: D1, and the Durable Objects' SQLite | 5 million |
| Rows written: D1, and the Durable Objects' SQLite | 100,000 |
| Storage | 5 GB each (D1, Durable Objects); R2 10 GB |

Reads while writing never reach Cloudflare: they come from the vault in the browser. What does reach it is changes going up and "what changed since #N" coming down. Three rules keep that inside the free plan:

1. **Batch the outbox.** One push per note at most every 5–10 seconds while typing, with only the latest text of each entry (older outbox rows for the same entry are dropped before sending). A change costs about 3–4 rows written (the entry, the change log, their indexes), so a full day of writing is about 20,000 rows; pushing every autosave would be several times the day's allowance.
2. **Hibernate the WebSockets** (the Durable Object WebSocket Hibernation API). A plain WebSocket keeps the object awake for as long as a tab is open, and two vaults open all day would use the whole awake-time allowance.
3. **Every query uses an index.** A query is billed for each row it scans, not each row it returns. The pull is `WHERE seq > ?` on the change log's primary key; the first download of a vault costs one row per entry. The session check reads one row by its id (or is a signed token, read from no table). In development the Worker logs `rows_read` and `rows_written` for each request, and a test fails when a pull of nothing reads more than a handful of rows.

Attachments go to R2 as bytes, never as rows. When a limit is hit the app keeps working on the device, the outbox keeps the changes, and the switcher says sync is paused until the limit resets.

## Sign-in

**Cloudflare Access, in front of a second copy of the app** (decided Dec 22; the details are the recommendation). Each person runs Writer in their own Cloudflare account, so the sign-in only has to know its owner. Access does that with nothing for us to build or keep safe: no passwords, no codes to email, no accounts table.

- **Two Workers from one repository.** The public demo stays as it is: files only, no sign-in, no sync. A second Wrangler file (`wrangler.private.jsonc`, yours and not in the repository) deploys the same app as a second Worker at its own address, and will have the Durable Object and the R2 bucket. The demo's file has neither, so it has no way to reach anyone's notes.
- **An Access application on that address**, with one rule: these email addresses. Signing in is a passkey, or a code by email; Google and GitHub can be added. A session lasts up to a month. It has to be an application on the hostname: the one-click Access on a Worker refuses WebSockets, which sync needs.
- **The Worker checks too.** It verifies the signed token Access adds to each request (`Cf-Access-Jwt-Assertion`: signature, issuer, audience, expiry) before it touches a Durable Object, and answers nothing without one. A mistake in the dashboard then can't open the notes.
- **The phone app can't use the browser's sign-in cookie**, because its page isn't on that address. It uses Access's OAuth for apps: the sign-in page opens in iOS's own sheet, and the app gets short-lived tokens that it renews and keeps in the Keychain. iOS makes the requests and holds the WebSocket: a page can't put a token on a WebSocket, and never needs to see one. **Still to try** on the real thing: a WebSocket through Access, on Wi-Fi and after the session ends.
- **Cost:** Zero Trust is free up to 50 people, though signing up for it asks for a payment method. R2 also asks for one.
- **Before:** an email code and passkeys built on the Worker. Still the way if Writer ever has accounts for other people.

## Privacy and encryption

- **Recommended: encrypted in transit and at rest (Cloudflare's own), not end-to-end, for the first version.** The server can then do what needs to read notes later: share links, server-side search, publishing.
- **Alternative: end-to-end** (as Obsidian Sync offers). The key comes from a passphrase or the passkey; the server only stores ciphertext. The strongest privacy, but a lost passphrase is lost notes, and sharing and server features get much harder. Can be added later as a per-vault option; adding it later means re-uploading that vault.

## Limits and costs (to settle before a public launch)

- A free tier needs a size cap (say 1 GB of attachments per account) and a rate limit per device.
- Durable Objects bill by duration while a WebSocket is open; they hibernate between messages, which keeps an idle vault close to free.
- Pricing is out of scope here.

## Steps, each one usable on its own

1. **Outbox in the vault** (schema 2): the `changes` table, written in the same transaction as each change; `sync_state`. Migrates schema 1 vaults. No server yet. *A few days.*
2. **Sign-in:** the private Worker, its Access application, the token check, and the phone app's sign-in.
3. **Sync server:** the vault Durable Object (accept changes, number them, answer "since #N", WebSocket notices), R2 uploads with hashes. Tested with two headless browsers. *About a week.*
4. **Sync in the app:** Turn On Sync, the main tab's sync loop, pull on start and on notice, status in the switcher, Workspaces on Your Account. Conflicts as in A. *About a week.*
5. **Pictures on demand:** download attachments when shown, cache with a size cap and eviction, prefetch for the notes in view. *A few days.*
6. **CRDT trial** (beside 2–5): Loro against Yjs on the kit's editor. Decides whether B follows.

Steps 1–5 are about four to five weeks of focused work.

## Decisions for Thomas

| | Recommended | Alternative |
| --- | --- | --- |
| Conflicts | A · Last write wins, other version kept; CRDT trial beside it | B · CRDT from the start |
| Sign-in | Cloudflare Access on a second, private address (chosen Dec 22) | Email code plus passkeys, on our Worker |
| Encryption | In transit and at rest; end-to-end later, per vault | End-to-end from the start |
| Where it runs | The same Cloudflare account as the app; sync at its own address | A separate domain or account |
