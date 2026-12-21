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
- Typing, in all three kinds of workspace: the app ends at the keyboard's top edge, the editor's bar sits on the keyboard, the line being typed is scrolled into view, and iOS's own bar (arrows and a tick) is hidden.

How the keyboard is handled: the shell does not resize the web view (`resize: 'none'`; the keyboard plugin's `native` and `body` modes did nothing on iOS 26.3, and without the plugin the page slid up under the status bar). The plugin reports the keyboard's height, and `src/lib/native.ts` sets `--pw-keyboard` (the app's shell ends there, `src/app.css`) and tells the editor (`setKeyboardInset`, `@parasolui/editor/keyboard`).

## The first second

A cold start has the note's text on screen about 1.25 s in, in the Simulator (1.7 s before this work), and takes typing about half a second after that: iOS zooms the launch screen up from the icon (about 0.45 s), WebKit starts its processes (the page's first script runs about a second in), the app's code runs, the database opens and the note is drawn. Most of that isn't ours to cut, so the app keeps the rest short and the same color throughout:

- **The launch screen** (`ios/App/App/Base.lproj/LaunchScreen.storyboard`) is one color, `LaunchBackground` in `Assets.xcassets`: Warm Studio Light's background (`#fbfaf7`), and Warm Studio Dark's (`#141310`) when the phone is in Dark Mode. iOS draws it before the app runs, so it follows the phone, not the theme picked in the app.
- **The theme is System until one is picked.** In the phone app System shows Warm Studio, light or dark with the phone (`system` in `src/theme-options.ts`), the same two colors as the launch screen, so a start never changes color, and the app follows the phone's setting while it is open. The shell saves that choice before a first start (`startOnSystemTheme` in `CapacitorView.swift`); a browser still starts on Warm Studio Dark. While the theme is System the shell doesn't hold the window light or dark (`setAppearance`'s `system`), or the page would never see the phone's setting change. A picked theme on a phone set the other way still starts with the launch screen's color for a moment: iOS has only the one launch screen.
- **The note is drawn from a kept copy** (`src/lib/first-screen.ts`, `src/panes/blocks/StartNote.svelte`, `handOver` in `App.svelte`). A phone's visit starts on the note that was open last, and the database that has it takes a few hundred milliseconds to open after the app's code has run. So the app keeps a copy of what that screen draws in localStorage (`parasol-writer:first-screen`): the note's title, icon and cover, its text as the editor keeps it, how far it was scrolled, a fingerprint of the whole note, and the list Back goes to. At a start the kit's own page and editor draw the note from the copy as soon as the app mounts, over the place where the note's own page will be. When the database has opened and that page is drawn under it (and its pictures have their sizes), the copy is taken away, with the page scrolled to wherever the copy was. The two are the same components with the same text, so nothing moves.
  - The copy is written a moment (1.5 s) after the note changes or another opens, and as the app is left; never on a keystroke. Only on a phone-width window.
  - It is capped at 300,000 characters: a longer note keeps its first blocks (`cut`). A database note keeps its pictures inside its text (`data:`); those are left out of the copy, and each one's size is kept instead (`pictures`), so the copy draws a tinted box of the picture's size and the text under it is where it was. The note's own page is put at the same place and given the same room while it is still under the copy, and the copy stays until the pictures on screen are in (a second at most).
  - Nothing can be typed into the copy (its text is `inert`, and takes no taps; it scrolls). A tap on it is remembered, and the caret goes there once the note's own page is in, when the fingerprint says it is the same note.
  - It is one way only: the copy is drawn in a source of its own that is saved nowhere, and nothing reads it back into the database. A copy that is missing, broken or another version's means the start waits for the database, as before. A note that was changed or deleted since (another window; later, sync) shows its old text until the database's page replaces it.
  - The copy is kept by screen (`screen: 'note'`), so a home screen's data can be kept beside it the same way.
  - An earlier build kept a picture of the screen in Caches instead. The shell deletes that file at start (`OldLaunchPicture` in `Launch.swift`), so no note's picture is left on disk.
- **The web view** (`WriterViewController` in `CapacitorView.swift`) is made as the app finishes launching, not when SwiftUI first asks for it, which starts WebKit about 80 ms sooner. It is see-through over the page's color from the last time the app ran (the launch screen's color while the theme is System), kept whenever the theme changes and as the app is left.
- **The page** paints `<html>` in the saved theme's background from a script at the top of `<head>`, before the stylesheet is in (`pageColors` in `vite.config.ts`).

What the first screen waits for is kept small:

- A phone's visit starts with the note's screen in front (`startsOnNote` in `App.svelte`, when there is a kept copy), not on home with a slide to the note once the database is open. The notes list behind the note is drawn after the note is (`listSeen`).
- The note's page and its editor are separate files. They are fetched while the database opens (`open()` in `src/lib/blocks/block-tree.svelte.ts`), not one after the other as each is first drawn.
- Audio players are made after the first screen is painted (`afterLaunch` in `src/lib/launch.ts`): WebKit sets up sound when the first one is made and holds the page while it does, 0.6 s in the Simulator.
- The command palette, the Trash dialogs and the formula editor load after the first frame or the first time each opens, as Settings does.

To time a start, launch with `PW_LAUNCH_TIMES` set (`SIMCTL_CHILD_PW_LAUNCH_TIMES=1 xcrun simctl launch --console-pty <device> com.example.parasolwriter`): the shell logs each step as `PWT <step> <ms since the process began>` (`LaunchClock` in `Launch.swift`), and the page can add its own with `webkit.messageHandlers.pwLaunch.postMessage({ mark })` (the handler is only there while the clock is on).

## Cards and the search field

`ios/App/App/PhoneCards.swift` has two plugins the page calls through `src/lib/phone/native-cards.ts`:

- `PhoneCards.pick({ title, message, rows, colors })` shows a sheet as tall as its rows and resolves to the row picked, or to nothing when it is put away. The default folder uses it. The colors are the app theme's.
- `PhoneSearchBar.show({ text, placeholder })` puts a search field and a Cancel button on the keyboard, at the bottom of the screen when the keyboard is away. It sends `change` with the text and `cancel`.

In a browser there is neither, and the page draws its own.

## The toolbar on the keyboard

On iOS the editor's tools are a native bar on the keyboard, not the web one: `KeyboardToolbarPlugin` in `ios/App/App/CapacitorView.swift`. The editor says which tools there are and which are pressed (`setKeyboardToolbarHost`, `@parasolui/editor/keyboard`; `src/lib/native.ts` passes them on), the bar draws them, and a press comes back as the tool's id for the editor to run.

- In a list, Outdent, Indent, Move up and Move down come first.
- Add block (+) puts a panel of every block, in two columns under their groups, in the keyboard's place; the button turns into a keyboard to go back.
- Format (Aa) is a second row: Bold, Italic, Underline, Strikethrough, Code, Link, and a way back.
- Image opens the app's media chooser. Delete removes the block. More opens the block's own menu (Turn into, Color, Duplicate…).
- With no editor in focus (a search field) the bar is only the button that puts the keyboard away.
- The keyboard, the bar and the panel are light or dark as the app's theme is.

The row of predicted words is taken off the keyboard to give the page its height; autocorrect stays on. `plugins.KeyboardToolbar.hidePredictionRow` in `capacitor.config.ts` switches it. It uses `hidePrediction` on the system's text input traits, which is **not a public API**: set the switch to false before sending a build to App Review. Apple's documented way (no spell check on the field) was tried and does not hide the row in a web view ([WebKit bug 230360](https://bugs.webkit.org/show_bug.cgi?id=230360)), and no public code was found that uses the undocumented setting, so there is no record of how App Review treats it.

In the Simulator, typing on the Mac's keyboard puts the on-screen keyboard away and leaves the bar at the bottom of the screen, as an iPhone with a hardware keyboard does. ⌘K brings the keyboard back.

On a phone a note has no status bar: word counts are in Note Info, and the writing timer is in the note's three-dot menu.

Open:


- A full-screen dialog (New Workspace) sits under the status bar at the top and does not move for the keyboard.
- Not run on a real iPhone. The Simulator does not show how iOS treats the app's storage under low disk space, or how typing feels.
- Sign-in through Cloudflare Access from inside the shell is untested: there is no sync server to sign in to yet. The app's pages come from `capacitor://localhost`, so a request to a server behind Access is cross-origin and the usual redirect to the Access sign-in page will not work from `fetch`; expect to open the sign-in in the system browser and hand the token back, or to use a service token.
- Service workers do not run in the shell (the pages are not served over https), so the web app's offline cache is unused there; the app's files are in the shell already.
- Android is not added.

## Recording audio

Record puts a recording in the open note: the microphone button on the keyboard's bar, or Audio recording in the `/` menu and the block panel. A card slides up with the time, the input level, the words as they're said (where the phone can write them), Pause, Stop, and an X that throws the recording away (it asks first after five seconds). Stop puts an audio block in the note at the caret and writes what was said under it.

- **The phone app** records in the shell (`RecorderPlugin` and `VoiceRecorder` in `ios/App/App/Recorder.swift`): 16 kHz mono AAC, about 14 MB an hour. It keeps going with the screen locked (the `audio` background mode), pauses for a call and picks up after it, and writes in one-minute segments joined at the end, so a crash loses at most the last minute. A recording under 1.5 seconds, or under 4 seconds and silent, is taken as a stray tap and not kept.
- **The record card** in the phone app is a system sheet drawn in Swift (`ios/App/App/RecordSheet.swift`, SwiftUI in a `UISheetPresentationController`), not the web card: iOS slides it and drags it, and nothing the page is doing can make it stutter. The plugin presents it before it starts the microphone, feeds it the time, level and words, and takes the theme's colors from the web app at `start`. Pause and Resume act on the recorder directly; Stop, Discard and Skip go to the web app as the `card` event, and the web app tells the sheet when it is saving, writing the words, or done (`card({ state })`). In a browser the kit's Drawer is the card. Anything else that slides over a note on the phone should be built the same way.
- **More (the three dots on the keyboard's bar)** opens the block's actions as a system sheet (`ios/App/App/BlockCard.swift`): Turn into and Color as second pages, Duplicate, Insert above, Insert below, Delete. The editor sends the rows (`KeyboardTool.card`) and does the one pressed; the app turns the swatches' tokens into colors the shell can draw (`cssHex`, `src/lib/native.ts`). The keyboard comes back when the sheet closes.
- **The words** come from Apple's on-device speech model (SpeechAnalyzer, iOS 26 and later). Nothing leaves the phone and there is no key. While recording, a second reader of the microphone writes them live for the card (`LiveCaptions`); when recording ends the saved audio is read again, which is what goes in the note, and the live words stand in if that fails. The first time, iOS downloads the model for the phone's language: the download starts with the recording, the card says so, and a failure is said. On an older iOS the recording goes in without text.
- **On the Lock Screen and in the Dynamic Island** (iOS 18 and later) a Live Activity shows the state and the time, with Pause or Resume and Stop. It is drawn by a widget extension (`ios/App/RecordingActivity`); `ios/App/Shared` is compiled into both the app and the extension. Its buttons run in the app without opening it. A Stop from there ends the recording while the web app may be asleep, so the result waits in the plugin's `stopped` event and goes into the note when the app is next in front.
- **A browser** records with MediaRecorder: the same screen and block, no text.
- **Where the file goes.** In a Markdown Files workspace it's a file in the note's `attachments` folder and the line `![Recording ….m4a](attachments/Recording ….m4a)`, which Obsidian plays too. In a Notes or Block Tree workspace it's kept in the workspace's database (the `files` table), so it's in a backup; Export as Markdown writes a line naming it and leaves the audio out.

The web side is `src/lib/recorder/recorder.svelte.ts` (the recorder, with the shell's and the browser's ways of recording behind it), `src/panes/RecorderSheet.svelte` (the card, the kit's Drawer) and `src/lib/editor/audio-embeds.svelte.ts` (the block).

Not there yet: a recording started from outside a note (the home screen, a Control Center control), recovering a recording after a crash or after the app is closed before a Lock Screen Stop reaches the note, and a summary.

## Running it on your iPhone

The app has a second target, the widget extension that draws the Live Activity. Its bundle id is the app's with `.RecordingActivity` on the end (`APP_BUNDLE_ID` in the Xcode project, which `npm run ios:phone` sets from `CAPACITOR_APP_ID`), and Xcode registers it on your team the first time.

1. In Xcode › Settings › Accounts, sign in with your Apple account (a free one works; its builds stop opening after 7 days and need installing again).
2. Put your team and an app id of your own in `.env.local` (git-ignored): `IOS_TEAM_ID=…` and `CAPACITOR_APP_ID=com.you.parasolwriter`.
3. On the iPhone turn on Developer Mode (Settings › Privacy & Security), connect it by cable and unlock it.
4. `npm run ios:phone` builds, signs, installs and opens the app (`build/ios-phone.sh`).

To bring a workspace over from a browser: Download Backup there, send the `.parasol` file to the iPhone (AirDrop, then Save to Files), and in the app's workspace menu choose Restore from Backup › Choose File. Checked in the Simulator. Until sync is built, the two copies don't follow each other.

