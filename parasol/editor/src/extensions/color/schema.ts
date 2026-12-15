/**
 * The two colour marks: `textColor` (Google Docs' and Notion's "Text colour") and `highlight`
 * (Google Docs' "Highlight colour", Notion's "Background colour" on text). Each holds one of the
 * palette's names; a mark of one type replaces another of the same type, so text has one text
 * colour and one highlight at most. Written with the colour's name in a data attribute, which is
 * what a paste reads back, and its theme colour inline (a `<mark>` keeps the text's own colour,
 * not the browser's black).
 *
 */
import type { MarkSpec } from 'prosemirror-model';
import { isColor, textColorVar, tintVar, type ColorName } from './palette';

const read = (attr: string) => (dom: HTMLElement | string) => {
	const color = typeof dom === 'string' ? null : dom.getAttribute(attr);
	return isColor(color) ? { color } : false;
};

export const colorMarks: Record<string, MarkSpec> = {
	textColor: {
		attrs: { color: { validate: 'string' } },
		parseDOM: [{ tag: 'span[data-text-color]', getAttrs: read('data-text-color') }],
		toDOM: (mark) => ['span', { 'data-text-color': mark.attrs.color, style: `color: ${textColorVar(mark.attrs.color as ColorName)}` }, 0],
	},
	highlight: {
		attrs: { color: { validate: 'string' } },
		parseDOM: [{ tag: 'mark[data-highlight]', getAttrs: read('data-highlight') }],
		toDOM: (mark) => ['mark', { 'data-highlight': mark.attrs.color, style: `background-color: ${tintVar(mark.attrs.color as ColorName)}; color: inherit` }, 0],
	},
};
