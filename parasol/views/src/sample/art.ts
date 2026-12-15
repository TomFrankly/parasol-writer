/** A picture made from a seed: a gradient with a few soft shapes on it, as an SVG data URL. */

function rng(seed: string) {
	let h = 2166136261
	for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
	return () => {
		h = Math.imul(h ^ (h >>> 15), 2246822507)
		h = Math.imul(h ^ (h >>> 13), 3266489909)
		h ^= h >>> 16
		return (h >>> 0) / 4294967296
	}
}

export function art(seed: string, w = 320, h = 240): string {
	const r = rng(seed)
	const hue = Math.floor(r() * 360)
	const hue2 = (hue + 40 + Math.floor(r() * 120)) % 360
	const angle = Math.floor(r() * 360)
	const c = (hh: number, s: number, l: number, a = 1) => `hsla(${hh} ${s}% ${l}% / ${a})`
	const shapes: string[] = []
	const count = 3 + Math.floor(r() * 4)
	for (let i = 0; i < count; i++) {
		const x = r() * w
		const y = r() * h
		const size = 30 + r() * 120
		const hh = (hue + Math.floor(r() * 180)) % 360
		const fill = c(hh, 70 + r() * 25, 55 + r() * 30, 0.35 + r() * 0.5)
		const kind = Math.floor(r() * 4)
		const rot = Math.floor(r() * 90)
		if (kind === 0) shapes.push(`<circle cx="${x}" cy="${y}" r="${size / 2}" fill="${fill}"/>`)
		else if (kind === 1) shapes.push(`<rect x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size * (0.5 + r())}" rx="${size / 5}" fill="${fill}" transform="rotate(${rot} ${x} ${y})"/>`)
		else if (kind === 2) shapes.push(`<polygon points="${x},${y - size / 2} ${x + size / 2},${y + size / 2} ${x - size / 2},${y + size / 2}" fill="${fill}" transform="rotate(${rot} ${x} ${y})"/>`)
		else shapes.push(`<circle cx="${x}" cy="${y}" r="${size / 2}" fill="none" stroke="${fill}" stroke-width="${6 + r() * 14}"/>`)
	}
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs><linearGradient id="g" gradientTransform="rotate(${angle} .5 .5)"><stop offset="0" stop-color="${c(hue, 75, 60)}"/><stop offset="1" stop-color="${c(hue2, 70, 35)}"/></linearGradient><filter id="b"><feGaussianBlur stdDeviation="${r() < 0.5 ? 0 : 2}"/></filter></defs><rect width="100%" height="100%" fill="url(#g)"/><g filter="url(#b)" style="mix-blend-mode:screen">${shapes.join('')}</g></svg>`
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
