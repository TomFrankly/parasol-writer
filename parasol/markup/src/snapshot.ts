/**
 * A screenshot of part of the window, made from the page itself (no screen-capture prompt): the
 * page is copied with every element's computed style written inline, drawn as an SVG image, and
 * cropped around a box, which is outlined. Markup's picked notes carry one.
 *
 * What it draws is the browser's own layout of that copy, so it is close to what's on screen but
 * not pixel-exact: fonts load from the page's own @font-face rules (same-origin style sheets),
 * pictures from this site come along, scrolled areas keep their scroll, and a `<canvas>` comes as
 * its picture. Another site's pictures and fonts are left out (the browser refuses them).
 * Markup's own toolbar and panels (`[data-markup-ui]`) are never in it.
 */

export type Rect = { x: number; y: number; width: number; height: number };

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'LINK', 'NOSCRIPT', 'TEMPLATE', 'META', 'TITLE', 'BASE', 'IFRAME', 'VIDEO', 'AUDIO', 'OBJECT', 'EMBED']);
const OWN_UI = '[data-markup-ui]';
const SVG_NS = 'http://www.w3.org/2000/svg';
const XHTML_NS = 'http://www.w3.org/1999/xhtml';

/** The window area to draw: `box` with `pad` around it, inside the window (the whole window when the box is bigger). */
export function cropOf(box: Rect, view: { width: number; height: number }, pad = 32): Rect {
	const x0 = Math.max(0, Math.floor(box.x - pad));
	const y0 = Math.max(0, Math.floor(box.y - pad));
	const x1 = Math.min(view.width, Math.ceil(box.x + box.width + pad));
	const y1 = Math.min(view.height, Math.ceil(box.y + box.height + pad));
	if (x1 - x0 < 4 || y1 - y0 < 4) return { x: 0, y: 0, width: view.width, height: view.height };
	return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

const intersects = (r: DOMRect, c: Rect) => r.right > c.x && r.left < c.x + c.width && r.bottom > c.y && r.top < c.y + c.height;

/** Whether anything inside `el` shows in `crop` (or might: a shadow root isn't looked into). */
function reaches(el: Element, crop: Rect): boolean {
	for (const kid of el.querySelectorAll('*')) {
		if (kid.shadowRoot) return true;
		const r = kid.getBoundingClientRect();
		if ((r.width || r.height) && intersects(r, crop)) return true;
	}
	return false;
}

/** Each tag's styles in an empty document, so a copy only writes what differs from them. */
class Defaults {
	#frame: HTMLIFrameElement | null = null;
	#cache = new Map<string, Map<string, string>>();
	of(tag: string, ns: string | null): Map<string, string> {
		const key = `${ns}:${tag}`;
		let map = this.#cache.get(key);
		if (map) return map;
		map = new Map();
		const doc = this.#doc();
		if (doc) {
			const el = ns === SVG_NS ? doc.createElementNS(SVG_NS, tag) : doc.createElement(tag);
			const host = ns === SVG_NS ? doc.body.appendChild(doc.createElementNS(SVG_NS, 'svg')) : doc.body;
			host.appendChild(el);
			const cs = doc.defaultView!.getComputedStyle(el);
			for (let i = 0; i < cs.length; i++) map.set(cs[i], cs.getPropertyValue(cs[i]));
			(ns === SVG_NS ? host : el).remove();
		}
		this.#cache.set(key, map);
		return map;
	}
	#doc(): Document | null {
		if (!this.#frame) {
			this.#frame = document.createElement('iframe');
			this.#frame.setAttribute('aria-hidden', 'true');
			this.#frame.tabIndex = -1;
			this.#frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:100px;height:100px;visibility:hidden;border:0';
			document.documentElement.append(this.#frame);
		}
		return this.#frame.contentDocument;
	}
	/**
	 * The page's own properties, without custom ones: the names a `<div>` has in the empty
	 * document. A page with a big theme gives every element a thousand or so variables, and
	 * walking those for each element is what made a snapshot of a large page slow.
	 */
	props(): string[] {
		this.#props ??= [...this.of('div', null).keys()].filter((p) => !p.startsWith('--'));
		return this.#props;
	}
	#props: string[] | undefined;
	done() {
		this.#frame?.remove();
	}
}

/**
 * `el`'s computed style, less what its tag has anyway, as an inline style. Only `props` are read
 * (custom properties are left out: values come resolved); every one of `cs`'s when none are given.
 */
function styleText(cs: CSSStyleDeclaration, base: Map<string, string>, props?: string[]): string {
	let out = '';
	const list = props?.length ? props : Array.from({ length: cs.length }, (_, i) => cs[i]);
	for (const prop of list) {
		if (prop.startsWith('--')) continue;
		const value = cs.getPropertyValue(prop);
		if (!value) continue;
		// Border and outline widths always go in: a `none` style computes them to 0 in the empty
		// document, so a page's `0 solid` would otherwise come back as a medium border.
		if (base.get(prop) === value && !WIDTHS.test(prop)) continue;
		out += `${prop}:${value};`;
	}
	return out;
}

const WIDTHS = /^(border-(top|right|bottom|left|block-start|block-end|inline-start|inline-end)-width|outline-width)$/;

const urlsIn = (value: string) => [...value.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)].map((m) => m[2]);

/** Reads same-origin files as data: addresses, each once. */
class Inline {
	#cache = new Map<string, Promise<string | null>>();
	get(url: string): Promise<string | null> {
		if (url.startsWith('data:')) return Promise.resolve(url);
		let p = this.#cache.get(url);
		if (!p) {
			p = (async () => {
				try {
					const abs = new URL(url, location.href);
					if (abs.origin !== location.origin) return null;
					const res = await fetch(abs);
					if (!res.ok) return null;
					return await blobToDataUrl(await res.blob());
				} catch {
					return null;
				}
			})();
			this.#cache.set(url, p);
		}
		return p;
	}
}

export function blobToDataUrl(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const r = new FileReader();
		r.onload = () => resolve(String(r.result));
		r.onerror = () => reject(r.error);
		r.readAsDataURL(blob);
	});
}

/** The page's @font-face rules for the families it uses, with their files inlined. */
async function fontFaces(families: Set<string>, inline: Inline): Promise<string> {
	const out: string[] = [];
	for (const sheet of document.styleSheets) {
		let rules: CSSRuleList;
		try {
			rules = sheet.cssRules;
		} catch {
			continue; // another site's sheet
		}
		const walk = async (list: CSSRuleList) => {
			for (const rule of list) {
				if (rule instanceof CSSFontFaceRule) {
					const family = rule.style.getPropertyValue('font-family').replace(/['"]/g, '').trim().toLowerCase();
					if (!families.has(family)) continue;
					let text = rule.cssText;
					const base = sheet.href ?? location.href;
					for (const u of urlsIn(text)) {
						const data = await inline.get(new URL(u, base).href);
						text = data ? text.split(u).join(data) : text;
					}
					out.push(text);
				} else if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules) await walk((rule as CSSGroupingRule).cssRules);
			}
		};
		await walk(rules);
	}
	return out.join('\n');
}

const familiesOf = (value: string) => value.split(',').map((f) => f.replace(/['"]/g, '').trim().toLowerCase());

/**
 * Draws the window area `crop` of the page as a PNG, `mark` outlined in `color`. Resolves to null
 * when the browser can't draw it.
 */
export async function snapshot(crop: Rect, opts: { mark?: Rect; color?: string; scale?: number } = {}): Promise<Blob | null> {
	const defaults = new Defaults();
	const inline = new Inline();
	const families = new Set<string>();
	const pending: Promise<void>[] = [];
	const pseudo: string[] = [];
	let n = 0;
	const props = defaults.props();

	function copy(node: Node, deep: boolean): Node | null {
		if (node.nodeType === Node.TEXT_NODE) return node.cloneNode(false);
		if (!(node instanceof Element)) return null;
		if (SKIP_TAGS.has(node.tagName) || node.matches(OWN_UI)) return null;
		const cs = getComputedStyle(node);
		// The page's <body> goes in as a <div>: the copy sits inside another document's body.
		const out = node === document.body ? document.createElement('div') : (node.cloneNode(false) as Element);
		// The page's own ids and handlers stay with the page.
		for (const a of [...out.attributes]) if (a.name === 'id' || a.name.startsWith('on')) out.removeAttribute(a.name);
		const ns = node.namespaceURI === SVG_NS ? SVG_NS : null;
		const visible = cs.display !== 'none';
		const r = node.getBoundingClientRect();
		const inCrop = visible && (intersects(r, crop) || cs.position === 'fixed' || cs.display === 'contents');
		if (node instanceof HTMLCanvasElement) {
			const img = document.createElement('img');
			try {
				img.src = node.toDataURL();
			} catch {
				// a canvas another site drew on
			}
			img.setAttribute('style', styleText(cs, defaults.of('img', null), props));
			return img;
		}
		if (node instanceof HTMLInputElement) {
			if (node.type === 'checkbox' || node.type === 'radio') node.checked ? out.setAttribute('checked', '') : out.removeAttribute('checked');
			else out.setAttribute('value', node.value);
		}
		if (node instanceof HTMLImageElement && inCrop && node.currentSrc) {
			const img = out as HTMLImageElement;
			img.removeAttribute('srcset');
			img.removeAttribute('loading');
			pending.push(
				inline.get(node.currentSrc).then((d): void => {
					if (d) img.src = d;
					else img.removeAttribute('src');
				})
			);
		}
		if (inCrop && cs.backgroundImage.includes('url(')) {
			const value = cs.backgroundImage;
			pending.push(
				(async () => {
					let v = value;
					for (const u of urlsIn(value)) {
						const d = await inline.get(u);
						v = v.split(u).join(d ?? '');
					}
					(out as HTMLElement).style?.setProperty('background-image', v);
				})()
			);
		}
		if (inCrop) for (const f of familiesOf(cs.fontFamily)) families.add(f);
		out.setAttribute('style', styleText(cs, defaults.of(node === document.body ? 'div' : node.localName, ns), props));
		// ::before and ::after, as rules for a class of its own.
		if (inCrop && !ns) {
			for (const which of ['::before', '::after'] as const) {
				const ps = getComputedStyle(node, which);
				if (ps.content === 'none' || ps.content === 'normal') continue;
				const cls = `parasol-snap-${++n}`;
				out.classList.add(cls);
				pseudo.push(`.${cls}${which}{${styleText(ps, new Map(), props)}}`);
			}
		}
		if (node instanceof HTMLTextAreaElement) out.textContent = node.value;
		// A box that clips and is away from the area keeps its size and none of its inside (what
		// doesn't clip can have children anywhere).
		const clips = cs.overflowX !== 'visible' && cs.overflowY !== 'visible';
		if (!deep || !visible || (!inCrop && clips)) return out;
		// Nor does one away from the area with nothing inside it in the area, when its size is
		// written out (an inline one's isn't): on a big page, that's most of it.
		if (!inCrop && cs.width.endsWith('px') && cs.height.endsWith('px') && !node.shadowRoot && !reaches(node, crop)) return out;
		const kids = node.shadowRoot ? [...node.shadowRoot.childNodes] : [...node.childNodes];
		const scrolled = node.scrollTop || node.scrollLeft;
		for (const kid of kids) {
			const c = copy(kid, true);
			if (!c) continue;
			// A scrolled area's copy starts unscrolled: its children move by the scroll instead.
			if (scrolled && c instanceof Element && kid instanceof Element) {
				const pos = getComputedStyle(kid).position;
				if (pos !== 'sticky' && pos !== 'fixed') (c as HTMLElement).style.setProperty('translate', `${-node.scrollLeft}px ${-node.scrollTop}px`);
			}
			out.appendChild(c);
		}
		return out;
	}

	try {
		const body = copy(document.body, true) as HTMLElement | null;
		if (!body) return null;
		await Promise.all(pending);
		const fonts = await fontFaces(families, inline);
		const root = getComputedStyle(document.documentElement);
		const vw = document.documentElement.clientWidth;
		const vh = document.documentElement.clientHeight;
		const wrap = document.createElementNS(XHTML_NS, 'div') as HTMLElement;
		wrap.setAttribute(
			'style',
			`position:relative;width:${vw}px;height:${vh}px;overflow:hidden;margin:0;translate:${-crop.x}px ${-crop.y}px;background:${root.backgroundColor};color-scheme:${root.colorScheme};font:${root.font};color:${root.color}`
		);
		const style = document.createElementNS(XHTML_NS, 'style');
		// Scroll bars stay out: the page's own are drawn by the system, outside the layout copied.
		style.textContent = `${fonts}\n*{scrollbar-width:none}\n${pseudo.join('\n')}`;
		wrap.append(style, body);
		const xml = new XMLSerializer().serializeToString(wrap);
		const svg = `<svg xmlns="${SVG_NS}" width="${crop.width}" height="${crop.height}"><foreignObject x="0" y="0" width="${vw}" height="${vh}">${xml}</foreignObject></svg>`;
		const img = new Image();
		img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
		await img.decode();
		const scale = opts.scale ?? Math.min(2, devicePixelRatio || 1);
		const canvas = document.createElement('canvas');
		canvas.width = Math.round(crop.width * scale);
		canvas.height = Math.round(crop.height * scale);
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;
		ctx.scale(scale, scale);
		ctx.drawImage(img, 0, 0);
		if (opts.mark) {
			ctx.strokeStyle = opts.color ?? (getComputedStyle(document.documentElement).getPropertyValue('--ring').trim() || 'currentColor');
			ctx.lineWidth = 2;
			const m = opts.mark;
			ctx.strokeRect(m.x - crop.x - 2, m.y - crop.y - 2, m.width + 4, m.height + 4);
		}
		return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
	} catch {
		return null;
	} finally {
		defaults.done();
	}
}

/** A screenshot around `el`, outlined: the area `pad` px around it, inside the window. */
export function snapshotOf(el: Element, opts: { pad?: number; color?: string } = {}): Promise<Blob | null> {
	const r = el.getBoundingClientRect();
	const mark = { x: r.left, y: r.top, width: r.width, height: r.height };
	const crop = cropOf(mark, { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }, opts.pad);
	return snapshot(crop, { mark, color: opts.color });
}
