/**
 * HTML from a file (a Word document's, through mammoth) as the editor's document. Imported HTML
 * is never trusted: it's read in a document with no window (nothing loads or runs, as a paste is,
 * extensions/paste/external-html.ts), then everything that could act is taken out before the
 * schema's rules read what's left:
 *
 * - scripts, styles, frames, forms, embedded objects, SVG and MathML go, with what they hold;
 * - every `on…` handler, `style`, `class`, `id` and `srcset` goes;
 * - a link keeps its address only if a page could follow it safely (web, mail, in-page or
 *   relative: `javascript:`, `data:` and the rest are dropped, the text stays);
 * - a picture stays only if it's on the web or a `data:` PNG, JPEG, GIF, WebP or AVIF (Word's
 *   pictures come as these); any other is dropped.
 *
 * Needs a DOM (the browser). After Bifocal's rich-html-sanitization.ts.
 */
import { DOMParser as PMDOMParser, type Node, type Schema } from 'prosemirror-model';
import { keptHref } from '../extensions/link';
import { externalHtmlBody } from '../extensions/paste';

const DROP = 'script, style, template, noscript, iframe, frame, frameset, object, embed, applet, form, input, button, select, textarea, svg, math, link, meta, base, audio, source, track, canvas, dialog, portal';
const DATA_PICTURE = /^data:image\/(png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]+$/i;
const KEEP_ATTRS = new Set(['href', 'src', 'alt', 'title', 'colspan', 'rowspan', 'start', 'type', 'reversed', 'value', 'lang', 'dir', 'align']);

/** A picture's address, if it may stay: a web address or a data: picture. */
function safeSrc(raw: string): string | null {
	const src = raw.trim();
	if (DATA_PICTURE.test(src)) return src.replace(/\s+/g, '');
	if (/^https?:\/\/[^\s/]/i.test(src)) return src;
	return null;
}

/** Imported HTML, cleaned (see the top of this file): the body of a windowless document. */
export function cleanImportedHtml(html: string): HTMLElement {
	const body = externalHtmlBody(html);
	for (const el of body.querySelectorAll(DROP)) el.remove();
	for (const el of [...body.querySelectorAll('*')]) {
		for (const { name } of [...el.attributes]) {
			const n = name.toLowerCase();
			if (!KEEP_ATTRS.has(n) && !n.startsWith('aria-') && !(n.startsWith('data-') && !/^data-(embed|directive)/.test(n))) el.removeAttribute(name);
		}
		const tag = el.tagName.toLowerCase();
		const href = el.getAttribute('href');
		if (href !== null) {
			// Kept as written (Word's bookmarks, `#_Toc…`, stay in-page links); an unsafe one stops being a link.
			const safe = keptHref(href);
			if (safe && tag === 'a') el.setAttribute('href', safe);
			else el.removeAttribute('href');
		}
		const src = el.getAttribute('src');
		if (src !== null || tag === 'img') {
			const safe = safeSrc(src ?? '');
			if (safe && tag === 'img') el.setAttribute('src', safe);
			else if (tag === 'img' || tag === 'video') el.remove();
			else el.removeAttribute('src');
		}
	}
	return body;
}

/** Imported HTML as a document of `schema`, cleaned first. What the schema has no node for comes in as its text. */
export function htmlToDoc(html: string, schema: Schema): Node {
	const doc = PMDOMParser.fromSchema(schema).parse(cleanImportedHtml(html));
	return doc.childCount ? doc : schema.topNodeType.createAndFill()!;
}
