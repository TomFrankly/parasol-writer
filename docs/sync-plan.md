# Sync and sign-in for database workspaces: the plan

Status: sign-in is live, and sync is built for **Notes workspaces** ([setting it up](private-copy.md)). Block Tree workspaces come next. Markdown workspaces never sync through Writer: their folders are files that other apps (Obsidian, iCloud Drive, Dropbox, git) already sync.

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
Browser tab (main tab, per workspace)    Cloudflare
┌──────────────────────────────┐       ┌───────────────────────────────────────┐
│ SQLite (worker, OPFS)        │ HTTPS │ Worker: checks the sign-in, routes    │
│  notes, folders, texts       │◄─────►│ Durable Object per workspace: items,  │
│  sync_*: what changed here   │  WS   │  numbered as they change (SQLite)     │
└──────────────────────────────┘       │ Durable Object per account: the list  │
                                       │ R2: pictures and files, by hash       │
                                       └───────────────────────────────────────┘
```

- **Items.** A workspace is a set of items with stable keys: a folder, a note's properties, a note's text, a list's views, an attachment, a setting (`src/lib/sync/tables.ts`). Moving or renaming a note changes one small item, not its text.
- **What changed here** is recorded by SQLite triggers, in the same transaction as the change (`vault-sync.ts`). The triggers also keep how the item was when it last matched the server: that's what a merge starts from. An item changed ten times is sent once, and one changed back isn't sent at all.
- **One Durable Object per workspace** numbers the changes. A push says which version it was made to. If the server has a newer one it refuses, and answers with it; the device merges and sends again.
- **Pulling** asks "what changed since #N?". The WebSocket only says there's something new, so a missed message never loses a change.
- **The main tab syncs** (`engine.ts`). Changes go up 2 seconds after the last one, and at least every 8 seconds while you type.
- **Pictures and recordings** are in one R2 bucket, under a prefix per workspace, by the hash of their bytes. Computers download them all; a phone downloads a recording when it's opened.

## When two devices change the same thing

- **A note's text** is merged block by block. Edits to different paragraphs all stay, and an open note takes them in around the caret.
- **The same paragraph changed on both:** the later save stays, and the other version of the note goes to Page History as "Edited on another device".
- **Anything else** (properties, tags, a folder's name) is merged one value at a time.
- **An edit beats a delete:** the note comes back.

Merging letter by letter (a CRDT) would only be needed for several people writing in one paragraph at once.

## Who runs it, and Cloudflare's free plan

Writer's sync is not a hosted service. The deployed demo is local only; someone who wants sync deploys the Worker from the repository to their own Cloudflare account. So the server has to fit one person (or a household) on the Workers Free plan, and say plainly when it doesn't. Download Backup and Restore from Backup stay the way out of any workspace, synced or not.

Free plan limits, per account per day (they reset at 00:00 UTC; past one, that kind of request fails until then):

| | Free per day |
| --- | --- |
| Worker requests | 100,000 |
| Durable Object requests (each WebSocket message counts) | 100,000 |
| Durable Object awake time | 13,000 GB-s (about 28 hours at 128 MB) |
| Rows read (the Durable Objects' SQLite) | 5 million |
| Rows written (the Durable Objects' SQLite) | 100,000 |
| Storage | Durable Objects 5 GB; R2 10 GB |

Reads while writing never reach Cloudflare: they come from the vault in the browser. What does reach it is changes going up and "what changed since #N" coming down. Three rules keep that inside the free plan:

1. **Send in batches.** At most one push every 8 seconds while typing, with only the latest version of each item. A change costs about 3–4 rows written (the entry, the change log, their indexes), so a full day of writing is about 20,000 rows; pushing every autosave would be several times the day's allowance.
2. **Hibernate the WebSockets** (the Durable Object WebSocket Hibernation API). A plain WebSocket keeps the object awake for as long as a tab is open, and two vaults open all day would use the whole awake-time allowance.
3. **Every query uses an index.** A query is billed for each row it scans, not each row it returns. The pull is `WHERE seq > ?` on the change log's primary key; the first download of a vault costs one row per entry. The session check reads one row by its id (or is a signed token, read from no table). In development the Worker logs `rows_read` and `rows_written` for each request, and a test fails when a pull of nothing reads more than a handful of rows.

Attachments go to R2 as bytes, never as rows. When a limit is hit the app keeps working on the device, the changes are kept, and sync says it's paused until the limit resets.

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

## Still to build

1. Sync for Block Tree workspaces: the items are already covered, not the app's side.
2. Pictures downloaded when they're shown. Today they come with their note.
3. A size limit on what a device keeps, and clearing files no note uses from R2.

## Decisions for Thomas

| | Recommended | Alternative |
| --- | --- | --- |
| Conflicts | Merged block by block, the other version kept in Page History (built) | Letter by letter (a CRDT) |
| Sign-in | Cloudflare Access on a second, private address (chosen Dec 22) | Email code plus passkeys, on our Worker |
| Encryption | In transit and at rest; end-to-end later, per vault | End-to-end from the start |
| Where it runs | The same Cloudflare account as the app; sync at its own address | A separate domain or account |
