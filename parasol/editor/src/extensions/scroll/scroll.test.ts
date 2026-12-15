/**
 * The scroller in jsdom, with laid-out boxes faked: it finds the scrolling ancestor,
 * measures from where a running animation is heading, and the plugin takes ProseMirror's
 * scroll-into-view. The real scrolling is in apps/catalog/tests/editor-scroll.spec.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, doc, editorWith, p } from '../../testing';
import { scrollToElement, scrollToSpan, scrollerOf } from './scroll';

function box(el: Element, top: number, height: number) {
	el.getBoundingClientRect = () => ({ top, bottom: top + height, height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON() {} });
}

/** A 400px-tall scroller at the top of the window with 4000px inside. */
function pane() {
	const el = document.createElement('div');
	el.style.overflowY = 'auto';
	let scrollTop = 0;
	Object.defineProperty(el, 'scrollHeight', { value: 4000 });
	Object.defineProperty(el, 'clientHeight', { value: 400 });
	Object.defineProperty(el, 'scrollTop', { get: () => scrollTop, set: (v: number) => (scrollTop = v) });
	el.scrollTo = ((o: ScrollToOptions) => (scrollTop = o.top ?? scrollTop)) as typeof el.scrollTo;
	box(el, 0, 400);
	document.body.append(el);
	return el;
}

beforeEach(() => {
	vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') }));
});

afterEach(() => {
	vi.unstubAllGlobals();
	document.body.innerHTML = '';
	cleanup();
});

describe('scrollerOf', () => {
	it('finds the nearest ancestor that scrolls, else the window', () => {
		const sc = pane();
		const inner = document.createElement('p');
		sc.append(inner);
		expect(scrollerOf(inner)).toBe(sc);
		expect(scrollerOf(document.createElement('p'))).toBe(document.scrollingElement ?? document.documentElement);
	});
});

describe('scrolling to things (reduced motion: jumps)', () => {
	it('steps a block below the view into it with 48px to spare', () => {
		const sc = pane();
		const block = document.createElement('p');
		sc.append(block);
		box(block, 380, 60);
		expect(scrollToElement(block)).toBe(0);
		expect(sc.scrollTop).toBe(440 - 352);
	});

	it('reveals only off screen, 30% in', () => {
		const sc = pane();
		const inner = document.createElement('p');
		sc.append(inner);
		scrollToSpan(inner, { top: 380, bottom: 400 }, null, { mode: 'reveal' });
		expect(sc.scrollTop).toBe(0);
		scrollToSpan(inner, { top: 500, bottom: 520 }, null, { mode: 'reveal' });
		expect(sc.scrollTop).toBe(520 - 400 + 120);
	});

	it('centers, even what is already in view', () => {
		const sc = pane();
		const inner = document.createElement('p');
		sc.append(inner);
		scrollToSpan(inner, { top: 290, bottom: 310 }, null, { mode: 'centre' });
		expect(sc.scrollTop).toBe(100);
	});
});

describe('the plugin', () => {
	it("takes ProseMirror's scroll-into-view", () => {
		const view = editorWith(doc(p('one<>')));
		const taken = view.someProp('handleScrollToSelection', (f) => f(view));
		expect(taken).toBe(true);
	});
});
