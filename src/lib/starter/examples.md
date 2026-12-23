This note has one of every block, so you can see how each one looks and try it out. To add any of them to a note of your own, type `/` on an empty line and pick from the menu.

## Text

A paragraph is where most of your writing goes. Select some of it and a toolbar comes up, where you can make it **bold**, *italic*, <u>underlined</u> or ~~crossed out~~, turn it into `code`, or make it [a link](https://thomasjfrank.com).

You can <span style="color: blue">color your text</span> or ==highlight it==, and <mark style="background-color: green">highlights come in other colors too</mark>.

### This is a smaller heading

Type `#` and a space for a big heading, `##` for a medium one, and `###` for a small one like this. The **Headings** tab in the side pane lists all of them, so you can jump around a long note.

## Lists

- Type `-` and a space to start a bulleted list
- Press Tab to move an item in a level
  - Like this one
  - And Shift + Tab to move it back out

1. Type `1.` and a space for a numbered list
2. The numbers fix themselves when you move things around

- [x] Type `[]` and a space for a to-do
- [ ] Call the accountant about estimated taxes
- [ ] Buy more coffee before the current bag runs out

## Toggles

<details>
<summary>Click the arrow to open this toggle</summary>

A toggle hides whatever you put inside it, which helps when a note gets long. Type `>` and a space to make one.

</details>

<details>
<summary><h3>A heading can be a toggle too</h3></summary>

Everything under the heading folds away with it.

</details>

## Quotes and callouts

> Type a quotation mark and a space at the start of a line to make a quote. I use these for lines from books I want to remember.

> [!NOTE]
> A callout sets something apart from the rest of the note. This one is a note.

> [!TIP]
> There’s one for tips.

> [!IMPORTANT]
> One for things your reader needs to know.

> [!WARNING]
> One for warnings.

> [!CAUTION]
> And one for the things you can’t undo.

## Columns

::::columns
:::column
**On the left**

Put two things side by side when you want to compare them.
:::
:::column
**On the right**

To make columns yourself, drag a block by its handle to the edge of another one.
:::
::::

## Tables

| Drink | Caffeine | Verdict |
| :-- | --: | :-- |
| Coffee | 95 mg | Yes |
| Green tea | 30 mg | Also yes |
| Decaf | 2 mg | Why, though |

## Code

Type three backticks to start a code block, then pick a language to get the right colors.

```js
function readingTime(words, wordsPerMinute = 238) {
	return Math.ceil(words / wordsPerMinute)
}
```

## Images

Drag an image into a note, paste one, or type `/image`. Click it to resize it or add a caption like the one below.

![Parasol Writer with a note open in Paper Mode](attachments/parasol-writer.webp "Parasol Writer, with a note open in Paper Mode")

## Videos

Paste a YouTube link on an empty line and choose **Embed** to play it right in the note. Here’s one from my channel.

![video](https://www.youtube.com/watch?v=31Rp5LemYeA "The Skill You're Slowly Losing")

## Audio

You can drag in an audio file, or type `/audio` to record one. This is the sound the writing timer makes when your time is up.

![Timer bell.mp3](attachments/timer-bell.mp3)

## Dividers

Type three hyphens to draw a line across the note.

---

## Footnotes

When you want to add something without interrupting yourself, use a footnote.[^1]

[^1]: Type `[^1]` where you want the number to go, then write the note down here.
