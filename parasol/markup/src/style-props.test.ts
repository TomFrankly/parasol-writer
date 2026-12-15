import { describe, expect, it } from 'vitest';
import { GROUPED, STYLE_GROUPS, defOf, parseNumber, searchProps, shows, sidesEqual, withChange } from './style-props';
import { report } from './report';
import type { Mark } from './state.svelte';

describe('Style property groups', () => {
	it('has the groups a design app has, in its order', () => {
		expect(STYLE_GROUPS.map((g) => g.label)).toEqual(['Layout', 'Size', 'Spacing', 'Position', 'Typography', 'Fill', 'Border', 'Effects', 'Overflow']);
	});

	it('covers what the issue lists for each group', () => {
		const props = (id: string) => STYLE_GROUPS.find((g) => g.id === id)!.props.flatMap((p) => [p.prop, ...(p.sides ?? []), ...(p.covers ?? [])]);
		expect(props('layout')).toEqual(expect.arrayContaining(['display', 'flex-direction', 'gap', 'align-items', 'justify-content', 'flex-wrap']));
		expect(props('size')).toEqual(expect.arrayContaining(['width', 'height', 'min-width', 'max-width', 'min-height', 'max-height']));
		expect(props('spacing')).toEqual(expect.arrayContaining(['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-left']));
		expect(props('position')).toEqual(expect.arrayContaining(['position', 'top', 'left', 'z-index']));
		expect(props('typography')).toEqual(expect.arrayContaining(['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-align', 'text-transform', 'color', 'font-style', 'text-decoration-line', 'font-variant', 'white-space', 'text-wrap']));
		expect(props('fill')).toEqual(expect.arrayContaining(['background-color', 'background-image']));
		expect(props('border')).toEqual(expect.arrayContaining(['border-width', 'border-style', 'border-color', 'border-top-left-radius', 'border-bottom-left-radius']));
		expect(props('effects')).toEqual(expect.arrayContaining(['opacity', 'box-shadow', 'filter', 'backdrop-filter', 'transform', 'transition']));
		expect(props('overflow')).toEqual(expect.arrayContaining(['overflow-x', 'overflow-y']));
	});

	it('lists each property once', () => {
		const all = STYLE_GROUPS.flatMap((g) => g.props.flatMap((p) => [p.prop, ...(p.sides ?? []), ...(p.covers ?? [])]));
		expect(new Set(all).size).toBe(all.length);
		expect(GROUPED.size).toBe(all.length);
	});

	it('gives each kind the field it needs', () => {
		for (const g of STYLE_GROUPS)
			for (const p of g.props) {
				if (p.kind === 'select' || p.kind === 'icons') expect(p.choices?.length, p.prop).toBeGreaterThan(1);
				if (p.kind === 'icons') expect(p.choices!.every((c) => c.icon), p.prop).toBe(true);
				if (p.kind === 'sides') expect([p.sides?.length, p.sideLabels?.length], p.prop).toEqual([4, 4]);
				if (p.kind === 'number') expect(p.unit, p.prop).toBeTypeOf('string');
			}
	});

	it('shows a flex box’s rows only on a flex box', () => {
		const direction = defOf('flex-direction');
		expect(shows(direction, { display: 'flex' })).toBe(true);
		expect(shows(direction, { display: 'block' })).toBe(false);
		expect(shows(defOf('gap'), { display: 'grid' })).toBe(true);
		expect(shows(defOf('top'), { position: 'static' })).toBe(false);
		expect(shows(defOf('top'), { position: 'absolute' })).toBe(true);
	});

	it('edits a property no group has by the kind its name suggests', () => {
		expect(defOf('outline-color').kind).toBe('color');
		expect(defOf('column-count').kind).toBe('text');
		expect(defOf('font-size').kind).toBe('number');
	});

	it('reads a value as a number and its unit, or not at all', () => {
		expect(parseNumber('12px')).toEqual({ n: 12, unit: 'px' });
		expect(parseNumber('-1.25em')).toEqual({ n: -1.25, unit: 'em' });
		expect(parseNumber('50%')).toEqual({ n: 50, unit: '%' });
		expect(parseNumber('400')).toEqual({ n: 400, unit: '' });
		expect(parseNumber('auto')).toBeNull();
		expect(parseNumber('1px 2px')).toBeNull();
		expect(sidesEqual(['4px', '4px', '4px', '4px'])).toBe(true);
		expect(sidesEqual(['4px', '8px', '4px', '8px'])).toBe(false);
	});
});

describe('Style property search', () => {
	const known = ['color', 'column-count', 'column-gap', 'outline-color', 'outline-width', 'padding-top', 'scroll-margin-top', '-webkit-line-clamp'];

	it('finds nothing for a blank query', () => {
		expect(searchProps('  ', known)).toEqual({ groups: [], more: [] });
	});

	it('finds a grouped property by its name, its label or a keyword, its group opened', () => {
		const byName = searchProps('padding', known);
		expect(byName.groups.map((g) => g.id)).toEqual(['spacing']);
		expect(byName.groups[0].open).toBe(true);
		expect(searchProps('tracking', known).groups[0].props.map((p) => p.prop)).toEqual(['letter-spacing']);
		expect(searchProps('corner', known).groups[0].props.map((p) => p.prop)).toEqual(['border-radius']);
	});

	it('finds any other property the browser knows, but none a group already has', () => {
		const r = searchProps('outline', known);
		expect(r.more).toEqual(['outline-color', 'outline-width']);
		expect(searchProps('padding', known).more).toEqual([]);
	});

	it('puts names that start with the query first', () => {
		expect(searchProps('col', known).more).toEqual(['column-count', 'column-gap', 'outline-color']);
	});

	it('needs every word typed, and leaves vendor prefixes out', () => {
		expect(searchProps('column gap', known).more).toEqual(['column-gap']);
		expect(searchProps('clamp', known).more).toEqual([]);
	});
});

describe('Style changes in the report', () => {
	it('keeps only what differs from the page', () => {
		let styles = withChange({}, 'font-size', '18px', '16px');
		styles = withChange(styles, 'color', '#ff0000', '#000000');
		expect(Object.keys(styles)).toEqual(['font-size', 'color']);
		styles = withChange(styles, 'font-size', '16px', '16px');
		expect(styles).toEqual({ color: { from: '#000000', to: '#ff0000' } });
		expect(withChange(styles, 'color', ' ', '#000000')).toEqual({});
	});

	it('a shorthand drops its sides’ own changes; a side set after it applies over it', () => {
		let styles = withChange({}, 'padding-top', '4px', '8px');
		styles = withChange(styles, 'padding', '12px', '8px', ['padding-top', 'padding-right', 'padding-bottom', 'padding-left']);
		expect(styles).toEqual({ padding: { from: '8px', to: '12px' } });
		styles = withChange(styles, 'padding-left', '20px', '8px');
		expect(Object.keys(styles)).toEqual(['padding', 'padding-left']);
	});

	it('the report lists only the changed properties', () => {
		let styles = withChange({}, 'padding-top', '24px', '8px');
		styles = withChange(styles, 'gap', '4px', '4px');
		styles = withChange(styles, 'font-size', '20px', '14px');
		const mark: Mark = { id: 'a', kind: 'style', styles, element: 'p', at: 'src/App.svelte:3:1', usedFrom: [], created: '2026-01-01T00:00:00Z' };
		const text = report([mark], 'Test');
		expect(text).toContain('- `padding-top`: 8px → 24px');
		expect(text).toContain('- `font-size`: 14px → 20px');
		expect(text).not.toContain('gap');
		const json = JSON.parse(text.slice(text.indexOf('[\n'), text.lastIndexOf(']') + 1));
		expect(Object.keys(json[0].styles)).toEqual(['padding-top', 'font-size']);
	});
});
