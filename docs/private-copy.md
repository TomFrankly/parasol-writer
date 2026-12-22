# Your own private copy

Writer's public demo keeps notes on the device and has no server. A private copy is the same app at an address of your own, in your own Cloudflare account, that only you can open. It's where sync will live ([the plan](sync-plan.md)). **Today it only signs you in:** notes don't sync yet.

[Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/) does the signing in. It's part of Zero Trust, which is free for up to 50 people. You need a domain on Cloudflare, and Wrangler signed in to your account.

## 1. Make the Access application

Do this first, so the address is never open. In the Zero Trust dashboard:

1. **Integrations › Identity providers:** add **Passkeys** if it isn't there.
2. **Access controls › Applications › Create new application › Self-hosted and private › Add public hostname**, and enter the address, such as `notes.example.com`. Leave the path empty.
3. Add an **Allow** policy that includes **Emails**: yours.
4. Turn off **Accept all available identity providers** and pick **Passkeys** and **One-time PIN** (a code by email).
5. Set the session duration to a month, and create it.
6. For the phone app: edit the application, and under **Advanced settings** turn on **Managed OAuth**. Turn off **Allow localhost clients** and **Allow loopback clients**, which it doesn't use. Allow the redirect URI `<your app id>:/oauth/callback`, where the app id is your `CAPACITOR_APP_ID`. Set the grant session to a month too: it's how long the phone stays signed in.
7. Copy the application's **Audience (AUD) tag**, and your team's domain (`your-team.cloudflareaccess.com`).

## 2. Deploy

```sh
cp wrangler.private.example.jsonc wrangler.private.jsonc   # git-ignored: fill in the address, team and AUD tag
npm run deploy:private
```

Open the address. Cloudflare asks you to sign in, then Writer opens. With the team or AUD tag left out, the copy answers nothing at all.

## 3. Sign in on the phone

Settings › Account: type the address and tap **Sign In**. The page opens in iOS's own sheet, where a passkey works as it does in Safari. **Check** then tries a request and a live connection (a WebSocket).

## How it's kept closed

- Access turns strangers away before they reach the Worker.
- The Worker checks again: each request, the app's own files included, needs the token Access signs (`server/access.ts`: signature, team, application, expiry, and an email).
- The phone app keeps its sign-in in the Keychain, on that phone only. The tokens never reach the web page, and are never sent along a redirect.

## Trying it on your Mac

`server/dev-access.mjs` stands in for Access: the same steps, with a page that has one button.

```sh
npm run build
node server/dev-access.mjs
npx wrangler dev -c wrangler.private.example.jsonc --port 5496 --var ACCESS_TEAM:http://localhost:5495 --var ACCESS_AUD:dev
```

Then sign in to `http://localhost:5495` from a debug build in the Simulator. Its access tokens last 20 seconds, so renewing them is easy to see.
