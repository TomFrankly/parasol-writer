/** Where the Text tool's insert line shows: the top and bottom edges of blocks of text only. */
import { afterEach, describe, expect, it } from 'vitest';
import { edgeAt, isTextBlock, textBlockOf } from './insert-edge';

afterEach(() => {
	document.body.innerHTML = '';
});

/** Gives `el` a box (jsdom draws nothing). */
function at(el: Element, top: number, height: number, left = 0, width = 300) {
	el.getBoundingClientRect = () => ({ top, height, left, width, bottom: top + height, right: left + width, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
}

function page() {
	document.body.innerHTML = `
		<main style="display: block">
			<p id="a" style="display: block">First <b style="display: inline">bold</b> line</p>
			<p id="b" style="display: block">Second line</p>
			<div id="row" style="display: flex">
				<button id="no" style="display: block">Not now</button>
				<button id="yes" style="display: block">Turn on</button>
			</div>
			<div id="wrap" style="display: block"><p id="c" style="display: block">Inside</p></div>
		</main>
		<div data-markup-ui><p id="own" style="display: block">Markup's own</p></div>`;
	const $ = (id: string) => document.getElementById(id)!;
	at($('a'), 0, 40);
	at($('b'), 50, 40);
	return $;
}

describe('isTextBlock', () => {
	it('is a block that holds running text, stacked in its parent', () => {
		const $ = page();
		expect(isTextBlock($('a'))).toBe(true);
		expect(isTextBlock($('c'))).toBe(true);
		// Side by side in a row: no edge above or below.
		expect(isTextBlock($('yes'))).toBe(false);
		// Only blocks inside it: the text is theirs.
		expect(isTextBlock($('wrap'))).toBe(false);
		expect(isTextBlock($('own'))).toBe(false);
		expect(isTextBlock(document.querySelector('b')!)).toBe(false);
	});

	it('finds the block an inline part sits in', () => {
		const $ = page();
		expect(textBlockOf(document.querySelector('b'))).toBe($('a'));
		expect(textBlockOf($('wrap'))).toBe(null);
	});
});

describe('edgeAt', () => {
	it('is the nearest top or bottom edge, above or below the block within 14px', () => {
		const $ = page();
		// Whatever is at a point: paragraph a over 0–40, b over 50–90, the main between.
		const hit = (_x: number, y: number) => (y >= 0 && y < 40 ? $('a') : y >= 50 && y < 90 ? $('b') : document.querySelector('main'));
		expect(edgeAt(100, 43, hit)).toMatchObject({ el: $('a'), before: false, y: 40, x: 0, width: 300 });
		expect(edgeAt(100, 48, hit)).toMatchObject({ el: $('b'), before: true, y: 50 });
		expect(edgeAt(100, -6, hit)).toMatchObject({ el: $('a'), before: true, y: 0 });
		expect(edgeAt(100, 103, hit)).toMatchObject({ el: $('b'), before: false, y: 90 });
		expect(edgeAt(100, 104, hit)).toBe(null);
	});

	it('shows inside a block only within a quarter of its height, so the middle is for its words', () => {
		const $ = page();
		const hit = () => $('a');
		expect(edgeAt(100, 9, hit)).toMatchObject({ before: true });
		expect(edgeAt(100, 31, hit)).toMatchObject({ before: false });
		expect(edgeAt(100, 20, hit)).toBe(null);
	});

	it('never shows past the block’s sides, or on parts that aren’t blocks of text', () => {
		const $ = page();
		expect(edgeAt(400, 41, () => $('a'))).toBe(null);
		at($('yes'), 100, 30);
		expect(edgeAt(10, 99, () => $('yes'))).toBe(null);
		at($('own'), 200, 30);
		expect(edgeAt(10, 199, () => $('own'))).toBe(null);
	});
});
