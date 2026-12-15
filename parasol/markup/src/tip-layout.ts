/**
 * Where markup's Tips tool puts each tooltip so none overlap: as near as it can to its own spot
 * (centred above its part, or below near the top of the window), moving out in steps above, below
 * and to the sides until it finds room, and always inside the window. A tip that had to move gets
 * a leader line back to its part.
 */
export type Rect = { left: number; top: number; width: number; height: number };
export type TipIn = { anchor: Rect; width: number; height: number };
export type TipOut = { left: number; top: number; moved: boolean; line: { x1: number; y1: number; x2: number; y2: number } | null };

const GAP = 4;
/** Space kept between two tips. */
const PAD = 3;
/** How far a tip may move from its spot before it's said to have moved (and gets a line). */
const NEAR = 6;
const LEVELS = 8;

const overlaps = (a: Rect, b: Rect) => a.left < b.left + b.width + PAD && b.left < a.left + a.width + PAD && a.top < b.top + b.height + PAD && b.top < a.top + a.height + PAD;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** Lays out `tips` in a `vw` × `vh` window, keeping `edge` from its sides. Returns them in the same order. */
export function layoutTips(tips: TipIn[], vw: number, vh: number, edge = 8): TipOut[] {
	const out: TipOut[] = new Array(tips.length);
	const placed: Rect[] = [];
	// Top to bottom, left to right, so a row of tips spreads the same way each time.
	const order = tips.map((_, i) => i).sort((a, b) => tips[a].anchor.top - tips[b].anchor.top || tips[a].anchor.left - tips[b].anchor.left);
	for (const i of order) {
		const { anchor: a, width: w, height: h } = tips[i];
		const inX = (x: number) => clamp(x, edge, vw - edge - w);
		const inY = (y: number) => clamp(y, edge, vh - edge - h);
		const above = a.top - GAP - h;
		const below = a.top + a.height + GAP;
		const first = above >= edge ? 'above' : 'below';
		const home = { left: inX(a.left + a.width / 2 - w / 2), top: inY(first === 'above' ? above : below) };
		let best = null as Rect | null;
		let bestD = Infinity;
		const tryAt = (left: number, top: number) => {
			const r = { left: inX(left), top: inY(top), width: w, height: h };
			const d = (r.left - home.left) ** 2 + (r.top - home.top) ** 2;
			if (d >= bestD || placed.some((p) => overlaps(p, r))) return;
			best = r;
			bestD = d;
		};
		tryAt(home.left, home.top);
		const stepY = h + PAD;
		const stepX = Math.max(24, w / 2 + PAD);
		for (let k = 0; k <= LEVELS && bestD > 0; k++) {
			for (const y of [above - k * stepY, below + k * stepY]) {
				for (let s = 0; s <= 3; s++) for (const dir of s ? [1, -1] : [0]) tryAt(home.left + dir * s * stepX, y);
			}
		}
		const at: Rect = best ?? { ...home, width: w, height: h };
		placed.push(at);
		const moved = Math.hypot(at.left - home.left, at.top - home.top) > NEAR;
		out[i] = { left: at.left, top: at.top, moved, line: moved ? leader(at, a) : null };
	}
	return out;
}

/** A line from the tip's nearest edge to the nearest point of its part. */
function leader(tip: Rect, a: Rect) {
	const cx = tip.left + tip.width / 2;
	const cy = tip.top + tip.height / 2;
	const x2 = clamp(cx, a.left, a.left + a.width);
	const y2 = clamp(cy, a.top, a.top + a.height);
	const x1 = clamp(x2, tip.left, tip.left + tip.width);
	const y1 = clamp(y2, tip.top, tip.top + tip.height);
	return Math.hypot(x2 - x1, y2 - y1) < 2 ? null : { x1, y1, x2, y2 };
}
