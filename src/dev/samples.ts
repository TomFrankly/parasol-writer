// palette-data: the editor's nine color names, as its Markdown writes them (not CSS colors).
/**
 * Dev builds: a set of sample blocks to insert into a note (Dev › Insert Sample Blocks), one of
 * each kind the editor writes as Markdown, to check how they look and save. The footnotes'
 * text goes at the end, where Markdown keeps it.
 */
export const SAMPLE_BLOCKS = `A paragraph with a link to [example.com](https://example.com), plus [a guide](https://example.com/guide) and the [blog](https://example.com/blog).

## Rich text

**bold**, *italic*, <u>underline</u>, ~~strikethrough~~, \`inline code\`, ==highlight==, and a **[bold link](https://example.com)**.

This line has a hard break.\\
The second line stays in the same paragraph.

## Colors

Text: <span style="color: gray">gray</span>, <span style="color: brown">brown</span>, <span style="color: orange">orange</span>, <span style="color: yellow">yellow</span>, <span style="color: green">green</span>, <span style="color: blue">blue</span>, <span style="color: purple">purple</span>, <span style="color: pink">pink</span> and <span style="color: red">red</span>.

Highlights: <mark style="background-color: gray">gray</mark>, <mark style="background-color: brown">brown</mark>, <mark style="background-color: orange">orange</mark>, ==yellow==, <mark style="background-color: green">green</mark>, <mark style="background-color: blue">blue</mark>, <mark style="background-color: purple">purple</mark>, <mark style="background-color: pink">pink</mark> and <mark style="background-color: red">red</mark>.

Mixed: <span style="color: blue">**bold blue** with ==a highlight== inside</span>, and <span style="color: red">~~red struck~~</span>.

## Headings

# Heading 1

## Heading 2

### Heading 3

#### Heading 4

## Lists

- Bullet
  - Bullet indented with **bold** and *italic*
    - Bullet indented again

1. Numbered
   1. Numbered indented
      1. See [example.com](https://example.com)

- [ ] To-do
  - [ ] To-do indented
    - [x] To-do checked

1. One
2. Two
3. Three
4. Four
5. Five
6. Six
7. Seven
8. Eight
9. Nine
10. Ten
11. Eleven

## Callouts

> [!NOTE]
> A note, with **bold** text and a [link](https://example.com).

> [!TIP]
> A tip.

> [!WARNING]
> A warning.

## Toggle

<details>
<summary>A toggle</summary>

What's inside it, hidden until it opens.

</details>

## Quote

> A quote can hold more than one paragraph. [This one links to example.com](https://example.com).
>
> The next line stays inside the quote.

## Code

\`\`\`js
function estimateReadTime(words, wpm = 180) {
  const minutes = words / wpm
  const totalSeconds = Math.round(minutes * 60)
  const mm = Math.floor(totalSeconds / 60)
  const ss = String(totalSeconds % 60).padStart(2, '0')
  return \`\${mm}:\${ss}\`
}
\`\`\`

## Table

| Page | Notes |
| --- | --- |
| [Home](https://example.com) | Landing page |
| [Guide](https://example.com/guide) | How-tos |
| [Blog](https://example.com/blog) | Articles |

## Footnotes

A sentence with a footnote.[^1] Another sentence with a second one.[^note]

---

Punctuation: “curly quotes”, ‘apostrophes’, en dash –, em dash —, ellipsis…

[^1]: The first footnote's text.
[^note]: The second footnote, with **bold** text.
`
