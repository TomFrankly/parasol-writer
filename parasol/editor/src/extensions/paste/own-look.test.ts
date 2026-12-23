/** The look a page's CSS gives an element, which a browser's copy writes into its style, isn't formatting on its words. */
import { DOMParser as PMDOMParser } from 'prosemirror-model';
import { describe, expect, it } from 'vitest';
import { schema } from '../../presets/page';
import { externalHtmlBody } from './external-html';

/** Each run of text with its marks but the link's: `text[strong,em]`. */
function marked(html: string): string {
	const out: string[] = [];
	PMDOMParser.fromSchema(schema)
		.parse(externalHtmlBody(html))
		.descendants((n) => {
			const marks = n.marks.map((m) => m.type.name).filter((m) => m !== 'link');
			if (n.isText) out.push(n.text!.trim() + (marks.length ? `[${marks.join()}]` : ''));
		});
	return out.join('|');
}
const COMPUTED = 'color: rgb(0, 0, 0); font-family: Inter; letter-spacing: normal; orphans: 2; widows: 2; text-transform: none; ';

describe("a page's own look", () => {
	it.each([
		['a heading', '<h2 style="box-sizing: border-box; font-weight: 700">Rule 1</h2>', 'Rule 1'],
		['a heading with a span', '<h3 style="font-weight: 600"><span style="font-weight: 600">Rule 1</span></h3>', 'Rule 1'],
		['part of a heading', `<span style="${COMPUTED}font-weight: 700; display: inline !important">Set up</span>`, 'Set up'],
		['part of an italic quote', `<span style="${COMPUTED}font-style: italic">Your brain</span>`, 'Your brain'],
		['a header cell', '<table><tr><th style="font-weight: 700">Day</th></tr><tr><td>Mon</td></tr></table>', 'Day|Mon'],
		['a link', '<p>See <a href="https://a.example/" style="font-weight: 600; text-decoration: underline">this</a></p>', 'See|this'],
		["Google Docs' link", '<p><a href="https://a.example/" style="text-decoration:none"><span style="color:#1155cc;text-decoration:underline">this</span></a></p>', 'this'],
		['a quote', '<blockquote style="font-style: italic"><p style="font-style: italic">Your brain</p></blockquote>', 'Your brain'],
		['Medium text', '<p><span style="font-weight: 500">Body</span></p>', 'Body'],
		['tags styled plain', '<p><b style="font-weight: 400">a</b> <em style="font-style: normal">b</em> <u style="text-decoration: none">c</u></p>', 'a b c'],
	])('%s stays plain', (_, html, text) => {
		expect(marked(html)).toBe(text);
	});
});

describe('formatting on words', () => {
	it.each([
		['bold by its tag, in a heading', '<h2 style="font-weight: 600">Rule <strong style="font-weight: 700">1</strong></h2>', 'Rule|1[strong]'],
		['bold copied with every style written out', `<p>a <strong style="${COMPUTED}font-weight: 700">b</strong></p>`, 'a|b[strong]'],
		["Google Docs' styles", '<b style="font-weight:normal"><p><span style="font-weight:400">a </span><span style="font-weight:700">b</span><span style="font-style:italic">c</span><span style="text-decoration:underline">d</span><span style="text-decoration:line-through">e</span></p></b>', 'a|b[strong]|c[em]|d[underline]|e[strikethrough]'],
		['bold and italic in a link', '<p><a href="https://a.example/" style="text-decoration: underline"><strong>b</strong><em>c</em></a></p>', 'b[strong]|c[em]'],
		['a bold word in a quote', '<blockquote style="font-style: italic"><p style="font-style: italic">a <b>b</b></p></blockquote>', 'a|b[strong]'],
	])('%s stays', (_, html, text) => {
		expect(marked(html)).toBe(text);
	});
});
