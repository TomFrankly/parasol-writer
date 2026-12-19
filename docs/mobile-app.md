# The phone app

The phone app is the same web app in a native shell made with [Capacitor](https://capacitorjs.com) 9. The shell is in `ios/`; the web app is built into `dist/` and copied in. Nothing about a workspace changes: notes are kept on the device, in the app's own storage.

## Build and run (iOS)

Needs a Mac with Xcode 26 and Node 24.

```bash
npm run build
npx cap sync ios
npx cap open ios
```

Then pick a simulator or your iPhone in Xcode and press Run. For a phone, choose your team under Signing & Capabilities first. To build under your own app id without changing the repo, set `CAPACITOR_APP_ID` before `npx cap sync` (the default, `com.example.parasolwriter`, is a placeholder).

`src/lib/native.ts` is the only web code that knows about the shell (`isNativeApp()`).

## Shell test, December 2026

Run in the iOS Simulator (iPhone 17 Pro, iOS 26.3), not yet on a phone.

Works:

- The app starts, and the first-visit card makes a workspace.
- A Notes workspace (SQLite in a worker, on the origin private file system) opens, saves, and keeps its notes when the app is quit and opened again, and when a new build is installed over the old one.
- The phone layout (home, list, note) and the safe areas at the top and bottom.
- The "Install Parasol Writer" note is not shown in the app.

Open:

- **The keyboard covers the line being typed.** Without the keyboard plugin the editor's bar rides on top of the keyboard, but the page slides up under the status bar and iOS shows its own bar (arrows and a tick) as well. With the plugin both of those are fixed, but the web view is not resized in any of its three modes (`native`, `body`, `none`), so the keyboard covers the caret and the editor's bar. Next: take the keyboard's height from the plugin's `keyboardWillShow` event and lay the app out with it.
- Not run on a real iPhone. The Simulator does not show how iOS treats the app's storage under low disk space, or how typing feels.
- Sign-in through Cloudflare Access from inside the shell is untested: there is no sync server to sign in to yet. The app's pages come from `capacitor://localhost`, so a request to a server behind Access is cross-origin and the usual redirect to the Access sign-in page will not work from `fetch`; expect to open the sign-in in the system browser and hand the token back, or to use a service token.
- Service workers do not run in the shell (the pages are not served over https), so the web app's offline cache is unused there; the app's files are in the shell already.
- Android is not added.
