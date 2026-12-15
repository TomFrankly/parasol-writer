import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Markup's surfaces sit in any app, outside the kit's [data-slot] parts, so nothing gives their
// edges the theme's border color: a bare `border` falls back to the text color, a heavy
// near-black line on a light theme. Every border in Markup names its color.
const here = resolve(import.meta.dirname);
const BORDER = /(?<![\w-])border(-[tblrxy])?(?![\w-])/;
const COLOR = /(?<![\w-])border-(border|input|parasol-[\w-]+|transparent|ring|primary|destructive[\w-]*|\(--[^)]*\)|\[[^\]]*\])/;

describe('Markup borders', () => {
	it('every border class names its color', () => {
		const bare: string[] = [];
		for (const file of readdirSync(here).filter((f) => f.endsWith('.svelte'))) {
			const text = readFileSync(resolve(here, file), 'utf8');
			for (const m of text.matchAll(/class="([^"]*)"/g)) {
				if (BORDER.test(m[1]) && !COLOR.test(m[1])) bare.push(`${file}: ${m[1]}`);
			}
		}
		expect(bare).toEqual([]);
	});

	it('the toolbar and panels take the menus’ edge', () => {
		const text = readFileSync(resolve(here, 'Markup.svelte'), 'utf8');
		const panels = [...text.matchAll(/class="([^"]*parasol-markup-panel[^"]*)"/g)].map((m) => m[1]);
		expect(panels.length).toBeGreaterThan(3);
		for (const c of panels) expect(c).toContain('border-parasol-menu-border');
	});
});
