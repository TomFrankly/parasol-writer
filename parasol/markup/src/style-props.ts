/**
 * The Style tool's properties, grouped as a design app's property panel groups them (Layout, Size,
 * Spacing, Position, Typography, Fill, Border, Effects, Overflow), each with the kind of field it
 * gets: a number with its unit, a color, a few icon choices, a dropdown, or free text. Also the
 * search over every CSS property, and how a change is kept on a style mark (only what differs).
 */
import type { IconName } from '@parasolui/ui/icon';
import type { StyleChange } from './state.svelte';
import type { Source } from './source';

/** The part the Style tool has open: what it looked like before (`base`) and what it has now. */
export type Styling = {
	el: Element;
	source: Source | null;
	base: Record<string, string>;
	values: Record<string, string>;
	/** The properties its styles set that no group edits, for the Other group. */
	declared: string[];
	/** The family the browser draws it in. */
	real: string;
	text: boolean;
	/** Its font size in px, for `normal` line height. */
	size: number;
};

/** A choice in a dropdown or a row of icons. */
export type Choice = { value: string; label: string; icon?: IconName };

/**
 * How a property is edited:
 * - `number`: a NumberField with the value's own unit (px when it has none yet); a keyword the
 *   page gives it (auto, none, normal) shows as text until the name is dragged or a number typed.
 * - `color`: the color picker; a part with no color gets an Add button.
 * - `icons`: a few choices as icons (alignment, direction).
 * - `select`: a dropdown of the property's keywords.
 * - `text`: free-form CSS (a shadow, a transform).
 * - `font`: the font picker.
 * - `sides`: a box of four numbers (padding, margin, radius) with a linked / unlinked toggle.
 * - `format`: Bold, Italic, Underline and Strikethrough as toggles (font-style and text-decoration-line).
 */
export type PropKind = 'number' | 'color' | 'icons' | 'select' | 'text' | 'font' | 'sides' | 'format';

export type PropDef = {
	prop: string;
	label: string;
	kind: PropKind;
	/** For `number`: the unit a bare number gets; '' for a unitless one (weight, z-index). */
	unit?: string;
	min?: number;
	max?: number;
	step?: number;
	/** For `number`: a value of 0–1 shown as a percentage (opacity). */
	percent?: boolean;
	choices?: Choice[];
	/** For `sides`: the four longhands, in the shorthand's order, and their short names. */
	sides?: [string, string, string, string];
	sideLabels?: [string, string, string, string];
	/** Other properties the row edits (format's text-decoration-line). */
	covers?: string[];
	/** Shown only while this holds (flex direction only on a flex box). */
	when?: (values: Record<string, string>) => boolean;
	/** More words the search finds it by. */
	keywords?: string;
};

export type PropGroup = { id: string; label: string; props: PropDef[]; open: boolean };

const choices = (...values: string[]): Choice[] => values.map((value) => ({ value, label: value }));
const isFlex = (v: Record<string, string>) => /flex/.test(v.display ?? '');
const isGrid = (v: Record<string, string>) => /grid/.test(v.display ?? '');
const isBox = (v: Record<string, string>) => isFlex(v) || isGrid(v);
const placed = (v: Record<string, string>) => (v.position ?? 'static') !== 'static';

const length = (prop: string, label: string, max = 2000, min = 0): PropDef => ({ prop, label, kind: 'number', unit: 'px', min, max, step: 1 });

export const STYLE_GROUPS: PropGroup[] = [
	{
		id: 'layout',
		label: 'Layout',
		open: true,
		props: [
			{ prop: 'display', label: 'Display', kind: 'select', choices: choices('block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid', 'contents', 'none') },
			{
				prop: 'flex-direction',
				label: 'Direction',
				kind: 'icons',
				when: isFlex,
				choices: [
					{ value: 'row', label: 'Row', icon: 'lucide:arrow-right' },
					{ value: 'column', label: 'Column', icon: 'lucide:arrow-down' },
					{ value: 'row-reverse', label: 'Row Reverse', icon: 'lucide:arrow-left' },
					{ value: 'column-reverse', label: 'Column Reverse', icon: 'lucide:arrow-up' }
				]
			},
			{ prop: 'flex-wrap', label: 'Wrap', kind: 'select', when: isFlex, choices: choices('nowrap', 'wrap', 'wrap-reverse') },
			{ prop: 'grid-template-columns', label: 'Columns', kind: 'text', when: isGrid },
			{ ...length('gap', 'Gap', 400), when: isBox },
			{ prop: 'align-items', label: 'Align', kind: 'select', when: isBox, choices: choices('normal', 'stretch', 'flex-start', 'center', 'flex-end', 'baseline') },
			{ prop: 'justify-content', label: 'Justify', kind: 'select', when: isBox, choices: choices('normal', 'flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly') },
			{ prop: 'flex', label: 'Flex', kind: 'text', keywords: 'grow shrink basis' },
			{ prop: 'align-self', label: 'Align Self', kind: 'select', choices: choices('auto', 'stretch', 'flex-start', 'center', 'flex-end', 'baseline') }
		]
	},
	{
		id: 'size',
		label: 'Size',
		open: true,
		props: [length('width', 'Width'), length('height', 'Height'), length('min-width', 'Min W'), length('max-width', 'Max W'), length('min-height', 'Min H'), length('max-height', 'Max H')]
	},
	{
		id: 'spacing',
		label: 'Spacing',
		open: true,
		props: [
			{ prop: 'padding', label: 'Padding', kind: 'sides', min: 0, max: 400, sides: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'], sideLabels: ['Top', 'Right', 'Bottom', 'Left'] },
			{ prop: 'margin', label: 'Margin', kind: 'sides', min: -400, max: 400, sides: ['margin-top', 'margin-right', 'margin-bottom', 'margin-left'], sideLabels: ['Top', 'Right', 'Bottom', 'Left'] }
		]
	},
	{
		id: 'position',
		label: 'Position',
		open: false,
		props: [
			{ prop: 'position', label: 'Position', kind: 'select', choices: choices('static', 'relative', 'absolute', 'fixed', 'sticky') },
			{ ...length('top', 'Top', 2000, -2000), when: placed },
			{ ...length('right', 'Right', 2000, -2000), when: placed },
			{ ...length('bottom', 'Bottom', 2000, -2000), when: placed },
			{ ...length('left', 'Left', 2000, -2000), when: placed },
			{ prop: 'z-index', label: 'Z Index', kind: 'number', unit: '', min: -1000, max: 10000, step: 1, keywords: 'layer stack' }
		]
	},
	{
		id: 'typography',
		label: 'Typography',
		open: true,
		props: [
			{ prop: 'font-family', label: 'Font', kind: 'font' },
			{ prop: 'font-size', label: 'Size', kind: 'number', unit: 'px', min: 1, max: 200, step: 1 },
			{ prop: 'font-weight', label: 'Weight', kind: 'number', unit: '', min: 100, max: 900, step: 100, keywords: 'bold' },
			{ prop: 'line-height', label: 'Line Height', kind: 'number', unit: 'px', min: 0, max: 400, step: 1 },
			{ prop: 'letter-spacing', label: 'Letter Spacing', kind: 'number', unit: 'px', min: -20, max: 50, step: 0.1, keywords: 'tracking' },
			{
				prop: 'text-align',
				label: 'Align',
				kind: 'icons',
				choices: [
					{ value: 'left', label: 'Align Left', icon: 'lucide:text-align-start' },
					{ value: 'center', label: 'Align Center', icon: 'lucide:text-align-center' },
					{ value: 'right', label: 'Align Right', icon: 'lucide:text-align-end' },
					{ value: 'justify', label: 'Justify', icon: 'lucide:text-align-justify' }
				]
			},
			{
				prop: 'text-transform',
				label: 'Case',
				kind: 'icons',
				choices: [
					{ value: 'none', label: 'Original Case', icon: 'lucide:case-sensitive' },
					{ value: 'uppercase', label: 'Uppercase', icon: 'lucide:case-upper' },
					{ value: 'lowercase', label: 'Lowercase', icon: 'lucide:case-lower' }
				]
			},
			{ prop: 'color', label: 'Color', kind: 'color', keywords: 'text color' },
			{ prop: 'font-style', label: 'Format', kind: 'format', covers: ['text-decoration-line'], keywords: 'bold italic underline strikethrough decoration' },
			{ prop: 'font-variant', label: 'Variant', kind: 'select', choices: choices('normal', 'small-caps', 'all-small-caps', 'tabular-nums') },
			{ prop: 'white-space', label: 'White Space', kind: 'select', choices: choices('normal', 'nowrap', 'pre', 'pre-wrap', 'pre-line', 'break-spaces') },
			{ prop: 'text-wrap', label: 'Text Wrap', kind: 'select', choices: choices('wrap', 'nowrap', 'balance', 'pretty') }
		]
	},
	{
		id: 'fill',
		label: 'Fill',
		open: true,
		props: [
			{ prop: 'background-color', label: 'Background', kind: 'color', keywords: 'fill' },
			{ prop: 'background-image', label: 'Image', kind: 'text', keywords: 'gradient background' }
		]
	},
	{
		id: 'border',
		label: 'Border',
		open: true,
		props: [
			{ prop: 'border-width', label: 'Width', kind: 'number', unit: 'px', min: 0, max: 50, step: 1, keywords: 'stroke' },
			{ prop: 'border-style', label: 'Style', kind: 'select', choices: choices('none', 'solid', 'dashed', 'dotted', 'double') },
			{ prop: 'border-color', label: 'Color', kind: 'color', keywords: 'stroke' },
			{
				prop: 'border-radius',
				label: 'Radius',
				kind: 'sides',
				min: 0,
				max: 400,
				sides: ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'],
				sideLabels: ['Top Left', 'Top Right', 'Bottom Right', 'Bottom Left'],
				keywords: 'corner'
			}
		]
	},
	{
		id: 'effects',
		label: 'Effects',
		open: false,
		props: [
			{ prop: 'opacity', label: 'Opacity', kind: 'number', unit: '%', min: 0, max: 100, step: 1, percent: true },
			{ prop: 'box-shadow', label: 'Shadow', kind: 'text', keywords: 'drop shadow' },
			{ prop: 'filter', label: 'Filter', kind: 'text', keywords: 'blur' },
			{ prop: 'backdrop-filter', label: 'Backdrop', kind: 'text', keywords: 'background blur' },
			{ prop: 'transform', label: 'Transform', kind: 'text', keywords: 'rotate scale translate' },
			{ prop: 'transition', label: 'Transition', kind: 'text', keywords: 'animation' },
			{ prop: 'cursor', label: 'Cursor', kind: 'select', choices: choices('auto', 'default', 'pointer', 'text', 'grab', 'not-allowed') }
		]
	},
	{
		id: 'overflow',
		label: 'Overflow',
		open: false,
		props: [
			{ prop: 'overflow-x', label: 'Overflow X', kind: 'select', choices: choices('visible', 'hidden', 'clip', 'scroll', 'auto'), keywords: 'clip content' },
			{ prop: 'overflow-y', label: 'Overflow Y', kind: 'select', choices: choices('visible', 'hidden', 'clip', 'scroll', 'auto'), keywords: 'clip content' },
			{ prop: 'text-overflow', label: 'Text Overflow', kind: 'select', choices: choices('clip', 'ellipsis'), keywords: 'truncate' }
		]
	}
];

/** Every property a group edits, the four sides of a box included. */
export const GROUPED = new Set(STYLE_GROUPS.flatMap((g) => g.props.flatMap((p) => [p.prop, ...(p.sides ?? []), ...(p.covers ?? [])])));

/** Where a property not in any group is edited: the kind its name suggests. */
export function defOf(prop: string): PropDef {
	for (const g of STYLE_GROUPS) for (const p of g.props) if (p.prop === prop) return p;
	const label = prop;
	if (/(^|-)color$/.test(prop) || prop === 'fill' || prop === 'stroke') return { prop, label, kind: 'color' };
	return { prop, label, kind: 'text' };
}

/** A value as a number and its unit ("12px" → 12, "px"); null for a keyword or a list ("auto", "1px 2px"). */
export function parseNumber(value: string): { n: number; unit: string } | null {
	const m = value.trim().match(/^(-?\d*\.?\d+(?:e-?\d+)?)([a-z%]*)$/i);
	if (!m) return null;
	return { n: Math.round(Number.parseFloat(m[1]) * 100) / 100, unit: m[2].toLowerCase() };
}

/** Whether a box's four sides are the same: it shows as one linked field. */
export const sidesEqual = (values: string[]) => values.every((v) => v === values[0]);

/** Whether a property row should show for these values (a group's `when`). */
export const shows = (p: PropDef, values: Record<string, string>) => !p.when || p.when(values);

/** A def's words for search: its property, its name and its keywords. */
const wordsOf = (p: PropDef) => `${p.prop} ${[...(p.sides ?? []), ...(p.covers ?? [])].join(' ')} ${p.label} ${p.keywords ?? ''}`.toLowerCase();

/**
 * The search: each group with only its properties that match (by property name, label or
 * keyword; every word typed must match), then the other CSS properties the browser knows
 * (`known`) whose names match, at most `limit` of them. A blank query lists nothing.
 */
export function searchProps(query: string, known: Iterable<string>, limit = 30): { groups: PropGroup[]; more: string[] } {
	const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
	if (!words.length) return { groups: [], more: [] };
	const hit = (text: string) => words.every((w) => text.includes(w));
	const groups = STYLE_GROUPS.map((g) => ({ ...g, open: true, props: g.props.filter((p) => hit(wordsOf(p)) || hit(g.label.toLowerCase())) })).filter((g) => g.props.length);
	const more: string[] = [];
	const seen = new Set<string>();
	for (const prop of known) {
		if (more.length >= limit) break;
		if (GROUPED.has(prop) || seen.has(prop) || prop.startsWith('-') || !hit(prop)) continue;
		seen.add(prop);
		more.push(prop);
	}
	// Names that start with what's typed come first, then the rest A → Z.
	const first = words[0];
	more.sort((a, b) => Number(!a.startsWith(first)) - Number(!b.startsWith(first)) || a.localeCompare(b));
	return { groups, more };
}

/**
 * A style mark's changes with `prop` set to `value`: a value back to the page's own (`base`) or an
 * empty one drops the property, so the report lists only what differs. Setting a shorthand drops
 * changes to its own longhands (`sides`), which it now covers.
 */
export function withChange(styles: Record<string, StyleChange>, prop: string, value: string, base: string, sides: readonly string[] = []): Record<string, StyleChange> {
	const next = { ...styles };
	for (const s of sides) delete next[s];
	const v = value.trim();
	if (!v || v === base) delete next[prop];
	else {
		// A change made again moves to the end, so it applies over a shorthand set before it.
		delete next[prop];
		next[prop] = { from: base, to: v };
	}
	return next;
}
