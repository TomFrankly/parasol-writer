# Phone to-do

Added Dec 20 from a scan of the build. It was written into a note in a browser workspace, and that browser's storage was cleared the next day, so the list lives here.

Dec 21: the home screen is picked: the Capture dock, with a Notes section of four tiles (All Notes, Bookmarks, Folders, Tags). The design gallery "Writer phone home" has the layout and a Journey page with each screen.

Seen in the Simulator build of Dec 20 unless it says otherwise. Things on the earlier phone polish list are not repeated.

### Launch and speed

- Cold start shows a white screen for 2 to 4 seconds, in a dark theme too. Give the launch screen and the web view the last theme's background color
- Everything loads before anything draws: one 2.9 MB script, a 600 KB stylesheet and a 660 KB icons file. Load Settings, the theme and icon pickers, data views, and the rarer blocks (PDF, code highlighting, formulas) when first used
- Draw the last screen from a small saved copy (titles and first lines) while the database opens, then swap in the real one
- Measure on the phone and show in the Dev panel: launch to first screen, tap to note drawn, keystroke to paint in a long note
- Start drawing a note on touch down, so the slide begins with the page ready
- Keep the last few notes' editors alive, so Back is instant
- Notes list: check a list of thousands scrolls at 120 Hz; cover thumbnails made at row size, decoded off the main thread
- Images are stored inside the note's text, so a note with photos parses megabytes on open. Store them as files, show a smaller copy in the note, full size on tap
- Saving and the word count should not run on the keystroke
- The keyboard opening should cost one layout, moving with the keyboard's own curve
- Coming back from the background: no reload if iOS kept the app; if it didn't, the same note, scroll position and caret
- The build is 17 MB, mostly sample cover images. Ship a few and fetch the rest
- Log when iOS ends the app for memory, and show it in the Dev panel
- Native SQLite in place of SQLite in the web view's storage: faster to open, and iOS can't clear it. The biggest single change here

### Getting around

- Home is the sidebar. Make it a dashboard (gallery: Writer phone home)
- The app opens on the last note, two Backs from home. Decide: last note, or home, or home after some hours away
- A note's header has Full screen and the side pane button, which do nothing useful on a phone. Keep Back, the title, Bookmark and the three dots
- Back sits at a different distance from the edge on the list and on a note
- Large titles that shrink as you scroll, as iOS lists do
- A note's row shows two dates with no labels, wrapping to three lines. On a phone: title, one line of the text, one date ("2h ago"), tags if they fit
- The list's sort, search and options row takes a full line. Pull down to search; put Sort and View Options in the header's menu
- A New Note button near the thumb (the bottom of the screen), not only the top right
- Tap the status bar to scroll to the top
- Select mode in a list: pick several, then Move, Tag, Delete in a bar at the bottom
- After Move to Trash, a message with Undo. Shake to undo
- Settings as an iOS settings list (a page pushes in), not two panes in a dialog
- The workspace switcher and the theme picker as sheets
- Empty states for a new folder, no search results, an empty Trash
- The Welcome note says "in this browser". On the phone it should say "on this iPhone"
- Follow the system's text size (Dynamic Type) and its light or dark setting, as an option
- iPad: sidebar, list and note as three columns; keyboard shortcuts; the pointer

### Writing

- Tapping below the last line puts the caret at the end of the note
- Return in the title moves to the text
- The caret stays above the keyboard and its bar at the end of a long note (check)
- Drag down on the note to put the keyboard away, following the finger
- The system's selection menu (Copy, Paste, Look Up) with Format and Link added
- Checkboxes and toggles in a note with 44pt targets
- Tapping a link: open it, with Edit on a long press
- Tapping an image opens it full screen with pinch to zoom, Save to Photos and Share
- Tables scroll sideways with the first column held; code blocks scroll and don't wrap
- Find in Note
- Apple's Writing Tools and dictation: check both work in the editor
- Autocorrect and smart punctuation on in text, off in code
- Hardware keyboard shortcuts (iPad, and a phone with a keyboard)

### Capture

- Quick note from home into a default folder you choose
- Voice note from home: a new note in the default folder, recording at once
- Photo or scan from home: camera or the document scanner straight into a new note
- "Paste as new note" when the clipboard has something
- Daily note: one tap opens today's note
- Share from other apps (text, links, images, PDFs) into a chosen folder
- Long-press the app icon: New Note, Record, Search
- Widgets: Home Screen (recent notes, New Note, Record), Lock Screen (New Note, Record)
- Shortcuts and Siri: New Note, Append to Note, Start Recording, Search Notes
- Links into the app (new note, record, a note by its id), which the widgets and Shortcuts use
- The system photo picker and camera in place of the file chooser

### Recorder

- Changing audio route (AirPods in or out, CarPlay) keeps recording. Covers the AirPods bug
- Write in the note while recording, with the recorder shrunk to a bar
- Mark a moment while recording; tap a word in the transcript to play from there
- Playback: speed, skip 15 seconds, keeps playing with the screen locked, controls on the Lock Screen
- Transcribe audio brought in from elsewhere; choose the language
- Trim a recording; share or export it
- Show a recording's size, and warn when storage is low

### Native capability

- Backups on the phone: write snapshots to the app's Documents folder, shown in the Files app, and optionally to iCloud Drive
- Back up (and later sync) in the background with iOS's background tasks
- Spotlight: notes show in the phone's search and open in the app
- Lock the app or one workspace with Face ID
- A Markdown Files workspace on a folder in Files or iCloud Drive
- Share a note out as Markdown, PDF or plain text; Print
- Quick Look for attachments (PDF, images, audio)
- Reminders: a notification from a date on a note
- Handoff to the Mac once sync exists
- Drag and drop between apps (iPad)
- App icon in light, dark and tinted; a real launch screen
- Remove the undocumented keyboard setting before App Review, add the privacy manifest, and get a TestFlight build out
- VoiceOver labels on the native toolbar and sheets; Reduce Motion honored in the slides
- Later: record from an Apple Watch; Android

### Safety

- A warning on a workspace that has never been backed up or synced
- Ask iOS to keep the app's storage (persistent storage), and check the database isn't in a folder iOS may clear

## Home dashboard (Dec 21)

Built: Home, the capture dock (Note, Voice, Photo), Folders and Tags lists, the list bar (Home, Search, New), Note opening a new note in the default folder, the native default-folder card and search field, opening on Home.

- [ ] Scan: a native document scanner, then the dock's fourth button
- [x] Search drawn by iOS above the keyboard
- [ ] Photo: test on a phone (the Simulator has no camera)
- [ ] The edge swipe follows the finger (today it goes back when the swipe ends)
- [ ] An external keyboard: once in the Simulator, typing stopped after the first letter in a new note until the text was tapped
- [ ] Check on a phone: the first tap after a screen change, Home from a note at depth, the transcript arriving after a voice capture

