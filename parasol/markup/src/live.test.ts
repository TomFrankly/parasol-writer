/** Duplicate's copies in the page: put after their element, kept there, and taken out with their mark. */
import { afterEach, describe, expect, it } from 'vitest';
import { BLANK_ATTR, copyText, copyWordsNode, keepEdits } from './live';
import { COPY_ATTR, type Mark } from './state.svelte';

const dup = (id: string, to: string, more: Partial<Mark> = {}): Mark => ({
	id,
	kind: 'duplicate',
	from: 'First line',
	to,
	element: 'p “First line”',
	at: null,
	usedFrom: [],
	quote: 'First line',
	pick: { source: null, chain: [], selector: '#first', box: { x: 0, y: 0, width: 0, height: 0 }, viewport: { width: 0, height: 0, dpr: 1 } },
	created: '2026-01-01T00:00:00Z',
	...more
});

const texts = () => [...document.querySelectorAll('main > p')].map((p) => copyText(p));

afterEach(() => (document.body.innerHTML = ''));

describe('duplicate copies', () => {
	it('go after their element (a copy of a copy after that copy) and leave with their mark', () => {
		document.body.innerHTML = '<main><p id="first">First <b>line</b></p><p>Last</p></main>';
		let marks: Mark[] = [dup('a', 'Second'), dup('b', 'Third', { after: 'a' })];
		const live = keepEdits(() => marks);
		expect(texts()).toEqual(['First line', 'Second', 'Third', 'Last']);
		const copy = live.copyOf('a')!;
		expect(copy.getAttribute(COPY_ATTR)).toBe('a');
		// The copy doesn't repeat the original's id.
		expect(copy.id).toBe('');
		expect(live.anchor('b')).toBe(live.copyOf('b'));
		marks = [marks[1]];
		live.refresh();
		expect(texts()).toEqual(['First line', 'Third', 'Last']);
		marks = [];
		live.refresh();
		expect(texts()).toEqual(['First line', 'Last']);
		live.stop();
	});

	it('come back after the page draws their element again, and go when markup stops', async () => {
		document.body.innerHTML = '<main><p id="first">First line</p></main>';
		const marks = [dup('a', 'Second')];
		const live = keepEdits(() => marks);
		expect(texts()).toEqual(['First line', 'Second']);
		// A re-render: the app draws its part again, without the copy.
		document.querySelector('main')!.innerHTML = '<p id="first">First line</p>';
		await new Promise((r) => setTimeout(r));
		expect(texts()).toEqual(['First line', 'Second']);
		live.stop();
		expect(texts()).toEqual(['First line']);
	});

	it('go before their element for a mark `before`; a blank one keeps a node to type its words in', () => {
		document.body.innerHTML = '<main><p id="first">First <b>line</b></p><p>Last</p></main>';
		const marks: Mark[] = [dup('a', '', { before: true })];
		const live = keepEdits(() => marks);
		expect(texts()).toEqual(['', 'First line', 'Last']);
		const copy = live.copyOf('a')!;
		expect(copy.hasAttribute(BLANK_ATTR)).toBe(true);
		const words = copyWordsNode(copy)!;
		expect(copy.contains(words)).toBe(true);
		words.data = 'Above';
		expect(texts()).toEqual(['Above', 'First line', 'Last']);
		live.stop();
	});
});
