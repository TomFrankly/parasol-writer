# Sync your notes with your own Cloudflare account

Out of the box, Writer keeps your notes on the device you wrote them on. If you want the same notes on your computer and your phone, you can run your own copy of Writer on Cloudflare. It lives at an address only you can open, and your notes sync through it.

There's no Parasol Writer server in the middle. Your text goes to a Durable Object (a small database Cloudflare runs for each workspace), and your images and recordings go to an R2 bucket, which is Cloudflare's file storage. Both are in your account.

Sync works for **Notes** workspaces. Block Tree workspaces don't sync yet. Markdown workspaces are files in your own folders, so sync those with whatever you use for files, like iCloud Drive, Dropbox or Git.

## What you need

- A Cloudflare account with a domain on it.
- [Node](https://nodejs.org) 24 or later.
- A payment method on your Cloudflare account. Everything here fits in the free plans for one person, but Cloudflare asks for a card before you can use R2 or Zero Trust.

You'll go through five steps: get the code, put a sign-in in front of your address, make the bucket, deploy, and turn on sync.

## 1. Get the code

Clone the repo, install it, and sign in to Cloudflare. The last command opens your browser.

```sh
git clone https://github.com/TomFrankly/parasol-writer.git
cd parasol-writer
npm install
npx wrangler login
```

## 2. Put a sign-in in front of your address

Do this before you deploy, so your address is never open to anyone else. [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/) handles the sign-in, and it's part of Zero Trust, which is free for up to 50 people.

In the Zero Trust dashboard:

1. Go to **Integrations › Identity providers** and add **Passkeys** if it isn't there yet.
2. Go to **Access controls › Applications**, click **Create new application**, and choose **Self-hosted and private**.
3. Click **Add public hostname** and enter the address you want, like `notes.example.com`. Leave the path empty.
4. Add an **Allow** policy that includes **Emails**, and enter yours. If you already have a policy like that, you can reuse it.
5. Turn off **Accept all available identity providers**, then pick **Passkeys** and **One-time PIN**. The PIN is a code sent to your email, so you can still get in from a device without your passkey.
6. Set the session duration to a month, so you aren't signing in every day, and create the application.
7. Copy two things for step 4: the application's **Audience (AUD) tag**, and your team domain, which looks like `your-team.cloudflareaccess.com`.

If you're going to use the [phone app](mobile-app.md), there's one more part. By default, Access only knows how to sign in browsers.

1. Edit the application, open **Advanced settings**, and turn on **Managed OAuth**.
2. Turn off **Allow localhost clients** and **Allow loopback clients**. Writer doesn't use them.
3. Add the redirect URI `<your app id>:/oauth/callback`, where the app id is the `CAPACITOR_APP_ID` you build the phone app with.
4. Set the grant session to a month. That's how long your phone stays signed in.

## 3. Make the R2 bucket

This is where your images and recordings go. You only do it once.

```sh
npx wrangler r2 bucket create parasol-writer-media
```

If Cloudflare says R2 isn't turned on, open **R2** in the dashboard, turn it on, and run the command again. You get 10 GB for free.

You don't need to set up the Durable Objects. Deploying makes them.

## 4. Deploy

Make your own settings file from the example:

```sh
cp wrangler.private.example.jsonc wrangler.private.jsonc
```

Open `wrangler.private.jsonc` and fill in three things:

| Setting | What to put there |
| - | - |
| `pattern` | Your address, like `notes.example.com` |
| `ACCESS_TEAM` | Your team domain from step 2 |
| `ACCESS_AUD` | The AUD tag from step 2 |

Git ignores this file, so your address stays out of the repo. Now deploy:

```sh
npm run deploy:private
```

Open your address in a private window. You should see Cloudflare's sign-in page, not Writer. Sign in, and Writer opens.

⚠️ If you see `Not signed in.` and no sign-in page, the Access application doesn't cover that address. Check the hostname you entered in step 2. Writer's server turns down every request that hasn't been through Access, so nobody can read your notes in the meantime.

## 5. Turn on sync

Nothing leaves your device until you turn sync on, one workspace at a time.

1. Open a Notes workspace, or make one.
2. Go to **Settings › Account** and turn on **Sync**. A cloud beside the workspace's name shows how it's going.
3. On your other computer, open the same address and sign in. Go to **Settings › Account**, find the workspace under **Workspaces on Your Account**, and click **Download**.

On your phone, go to **Settings › Account** first, type your address and tap **Sign In**. Then download the workspace the same way.

Now type something on one device and watch it show up on the other. It takes a couple of seconds.

## Good to know

**If you edit the same note in two places,** Writer puts the edits together paragraph by paragraph. If you changed the same paragraph in both, the later one stays and the other goes to the note's **Page History**.

**Your notes stay on each device too,** so you can write offline. Changes sync when you're back online.

**Sync isn't a backup.** If you delete a note for good on one device, it's gone from all of them. Go to **Settings › Backups** to keep copies somewhere else.

**Your notes aren't end-to-end encrypted.** They're encrypted on the way to Cloudflare and where they're stored, but someone with access to your Cloudflare account could read them.

**To see what's stored,** open **Workers & Pages** in Cloudflare's dashboard and pick `parasol-writer-private`. Each workspace is one Durable Object of the class `WorkspaceObject`, and **Copy ID** in **Settings › Account** gives you the ID to look for. Files are in the `parasol-writer-media` bucket, in a folder for each workspace.

**To update,** pull the latest code and deploy again:

```sh
git pull
npm install
npm run deploy:private
```

## How it's kept closed

- Access turns strangers away before they reach Writer's server.
- The server checks again. Every request, even for the app's own files, needs a token signed by Access (`server/access.ts` checks its signature, team, application, expiry and email).
- With the team domain or AUD tag left out, the server answers nothing at all.
- The phone app keeps its sign-in in the iPhone's Keychain. The app's web page never sees the tokens.

[Sync and sign-in: the plan](sync-plan.md) covers how syncing works inside, and Cloudflare's free limits.

## Try it without Cloudflare

If you're changing the sync code, you can run all of this on your computer. `server/dev-access.mjs` stands in for Access, with a sign-in page that has one button.

```sh
npm run build
node server/dev-access.mjs
npx wrangler dev -c wrangler.private.example.jsonc --port 5496 --var ACCESS_TEAM:http://localhost:5495 --var ACCESS_AUD:dev
```

In a browser, open `http://localhost:5495/cdn-cgi/access/sign-in`. In a debug build in the Simulator, sign in to `http://localhost:5495`. Its access tokens last 20 seconds, so you can watch them renew.
