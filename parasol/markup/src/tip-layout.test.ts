import { describe, expect, it } from 'vitest';
import { layoutTips, type Rect } from './tip-layout';

const box = (left: number, top: number, width = 20, height = 20): Rect => ({ left, top, width, height });
const rectOf = (t: { left: number; top: number }, w: number, h: number) => ({ left: t.left, top: t.top, width: w, height: h });
const overlap = (a: Rect, b: Rect) => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

describe('layoutTips', () => {
	it('puts a lone tip centered above its part, with no line', () => {
		const [t] = layoutTips([{ anchor: box(100, 100), width: 60, height: 20 }], 800, 600);
		expect(t).toEqual({ left: 80, top: 76, moved: false, line: null });
	});

	it('puts a tip below its part near the top of the window', () => {
		const [t] = layoutTips([{ anchor: box(100, 10), width: 60, height: 20 }], 800, 600);
		expect(t.top).toBe(34);
		expect(t.moved).toBe(false);
	});

	it('spreads tips on a row of close parts so none overlap, with lines for the moved ones', () => {
		const tips = Array.from({ length: 6 }, (_, i) => ({ anchor: box(200 + i * 22, 300), width: 120, height: 22 }));
		const out = layoutTips(tips, 1000, 800);
		const rects = out.map((t, i) => rectOf(t, tips[i].width, tips[i].height));
		for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i], rects[j])).toBe(false);
		expect(out.filter((t) => t.moved).length).toBeGreaterThan(0);
		for (const t of out) if (t.moved) expect(t.line).not.toBeNull();
	});

	it('keeps every tip inside the window', () => {
		const tips = Array.from({ length: 10 }, () => ({ anchor: box(790, 590, 10, 10), width: 100, height: 20 }));
		for (const t of layoutTips(tips, 800, 600)) {
			expect(t.left).toBeGreaterThanOrEqual(8);
			expect(t.left + 100).toBeLessThanOrEqual(792);
			expect(t.top).toBeGreaterThanOrEqual(8);
			expect(t.top + 20).toBeLessThanOrEqual(592);
		}
	});
});
