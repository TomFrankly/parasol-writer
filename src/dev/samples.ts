/**
 * Dev builds: a set of sample blocks to insert into a note (Dev › Insert Sample Blocks), one of
 * each kind the editor writes as Markdown, to check how they look and save.
 */
export const SAMPLE_BLOCKS = `# Sample content

A paragraph with a link to [example.com](https://example.com), plus [a guide](https://example.com/guide) and the [blog](https://example.com/blog).

## Rich text

**bold**, *italic*, ~~strikethrough~~, \`inline code\`, ==highlight==, and a **[bold link](https://example.com)**.

This line has a hard break.\\
The second line stays in the same paragraph.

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

## Footnote

A sentence with a footnote.[^1]

[^1]: The footnote's text.

---

Punctuation: “curly quotes”, ‘apostrophes’, en dash –, em dash —, ellipsis…
`
