/**
 * `@parasolui/editor/markdown`: Markdown in and out of any schema built from extensions, by their
 * `markdown` rules, with no DOM or Svelte (a server or a static site build loads it). The rules
 * for the extensions' own nodes (tables, toggles, callouts) and for nodes Parasol UI doesn't have yet
 * (footnotes) are here for those extensions to use, and the syntax helpers for a host's own rules.
 * Attribute blocks (`{rel="nofollow"}` after a link, `{align=right width=300}` after a picture,
 * `{#id}` after a heading) are kept on the node or mark as written; attributes.ts reads and changes them.
 *
 */
export { fromMarkdown, inlineMarkdown, markdownToNodes } from './read';
export type { LineBreaks, ReadOptions } from './read';
export { toMarkdown, writeMarkdown, writeMarkdownCached } from './write';
export { looksLikeMarkdown, standaloneUrl } from './parse';
export { mergeRules, rulesOf } from './rules';
export * as markdownSyntax from './syntax';
export { attributesAt, attributeOf, attributeWords, keptAttributes, readAttributes, withAttribute, withAttributeWord, type Attribute } from './attributes';
export { tableMarkdown, createTable, isTableStart, writeTable, type CellAlign } from './nodes/table';
export { toggleMarkdown, readDetails, DETAILS_OPEN, DETAILS_CLOSE } from './nodes/toggle';
export { calloutMarkdown, calloutKind, calloutKindOrNone, kindIcon, CALLOUT_KINDS, CALLOUT_HEAD, type CalloutKind } from './nodes/callout';
export { directiveMarkdown, readDirective, writeDirective, labelText, type DirectiveLine } from './nodes/directive';
export { htmlCommentMarkdown } from './nodes/html-comment';
export { footnoteMarkdown, footnoteOrder, footnotesLast, footnoteRefAt, FOOTNOTE_DEF } from './nodes/footnote';
export type { MarkdownRules, MarkdownBlockRule, MarkdownInlineRule, MarkdownMarkWriter, MarkdownNodeWriter, MarkdownReader, MarkdownInlineReader, MarkdownWriter } from '../core/markdown';
