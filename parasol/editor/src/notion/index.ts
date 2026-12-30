/**
 * `@parasolui/editor/notion`: a Notion page's text in and out of the editor, with no DOM or Svelte (it
 * loads in Node too).
 *
 * Notion writes formatting as tags (`<b>`, `<span color="blue_bg">`, `<callout icon="💡">`), which no
 * other Markdown has, so `@parasolui/editor/markdown` shows them as text. This reads and writes Notion's
 * Markdown, version 2, as its `GET` and `PATCH /v1/pages/{id}/markdown` give and take it.
 *
 * A text is read as pieces: a piece is what stands between two blank lines, with a tag's whole inside
 * (or a list, a table, a fence) as one. Each keeps the words Notion wrote it in, and is written back in
 * those words for as long as its blocks are as they were read. So what the editor has no way to say (a
 * cell's own color beside its row's) only goes when that very block is changed.
 *
 * What the editor has no block for (a subpage, a synced block, an equation) stays in the page as an
 * unsupported block that can be moved but not edited, and holds Notion's own words for it (`notion`).
 *
 *     const { doc, pieces } = readNotion(markdown)              // doc: PageEditor's initialDoc
 *     const now = writeNotion(edited, pieces)                   // edited: what PageEditor saved
 *     const change = changeFor(pieces.map((p) => p.text), now.map((p) => p.text))
 *     // null: nothing to send. Else the PATCH's body, beside `markdown_version: 'v2'`.
 *     const next = answered(now, answer.markdown)               // the pieces for the next save
 */
export { readNotion, piecesOf, keptOf, holds, type NotionReadOptions, type NotionText } from './read'
export { writeNotion, answered } from './write'
export { changeFor, type NotionChange } from './change'
export { type NotionBlock, type NotionPiece } from './blocks'
