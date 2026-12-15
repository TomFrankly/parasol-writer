/**
 * Google Fonts for the Style tool: the list of families (most popular first, from a copy of the
 * Google Fonts catalog in google-fonts.json, read only when the list first opens) and loading one
 * from fonts.googleapis.com to try it on the page.
 */

export type FontEntry = { family: string; category: string; variants: string[] };

let catalog: Promise<FontEntry[]> | null = null;

/** All Google Fonts families, most popular first. Loaded on first use. */
export function fontCatalog(): Promise<FontEntry[]> {
	catalog ??= import('./google-fonts.json').then((m) =>
		(m.default as [string, string, string][]).map(([family, category, v]) => ({ family, category, variants: v.split(',') }))
	);
	return catalog;
}

/** The family's address on Google Fonts' CSS API, `+` for spaces. */
export const fontQuery = (family: string) => encodeURIComponent(family).replace(/%20/g, '+');

/** Whether the page already has `family` (its own font, such as Geist), so nothing need load. */
function onPage(family: string) {
	for (const face of document.fonts ?? []) if (face.family.replace(/^['"]|['"]$/g, '') === family) return true;
	return false;
}

function nearest(variants: string[], weight: number, italic: boolean): string {
	const pool = variants.filter((v) => v.endsWith('i') === italic);
	const list = pool.length ? pool : variants;
	let best = list[0] ?? '400';
	for (const v of list) if (Math.abs(parseInt(v) - weight) < Math.abs(parseInt(best) - weight)) best = v;
	return best;
}

const requested = new Map<string, Promise<void>>();

/** Loads `family` from Google Fonts in the weights asked for (and italics), once per family and set. */
export function loadFont(family: string, weights: number[] = [400]): Promise<void> {
	if (typeof document === 'undefined' || !family || onPage(family)) return Promise.resolve();
	const key = `${family}|${weights.join(',')}`;
	let p = requested.get(key);
	if (!p) {
		p = (async () => {
			const entry = (await fontCatalog()).find((f) => f.family === family);
			if (!entry) return;
			const want = new Set(weights.flatMap((w) => [nearest(entry.variants, w, false), nearest(entry.variants, w, true)]));
			const axes = [...want]
				.map((v) => [v.endsWith('i') ? 1 : 0, parseInt(v)] as const)
				.sort((a, b) => a[0] - b[0] || a[1] - b[1])
				.map(([i, w]) => `${i},${w}`)
				.join(';');
			await new Promise<void>((resolve) => {
				const link = document.createElement('link');
				link.rel = 'stylesheet';
				link.href = `https://fonts.googleapis.com/css2?family=${fontQuery(family)}:ital,wght@${axes}&display=swap`;
				link.onload = link.onerror = () => resolve();
				document.head.append(link);
			});
		})();
		requested.set(key, p);
	}
	return p;
}

const previewed = new Set<string>();

/**
 * The name a family's preview loads under. The preview holds only the letters of the name, so it
 * gets a name of its own: under the real one it would stand in for the whole font on the page.
 */
export const previewFamily = (family: string) => `${family} (Markup preview)`;

/** Loads just the letters of a family's name, so a list can show each name in its own typeface. */
export function loadFontName(family: string) {
	if (previewed.has(family) || onPage(family)) return;
	previewed.add(family);
	const href = `https://fonts.googleapis.com/css2?family=${fontQuery(family)}&text=${encodeURIComponent(family)}&display=swap`;
	void fetch(href)
		.then((r) => (r.ok ? r.text() : ''))
		.then((css) => {
			if (!css) return;
			const style = document.createElement('style');
			style.textContent = css.replace(/font-family:\s*'[^']*'/g, `font-family: '${previewFamily(family).replace(/'/g, "\\'")}'`);
			document.head.append(style);
		})
		.catch(() => {});
}
