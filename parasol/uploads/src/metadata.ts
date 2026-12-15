/**
 * Photo metadata removed from the bytes, without decoding or re-encoding the picture (so no
 * quality is lost and it stays fast).
 *
 * - `location`: where the photo was taken goes (EXIF GPS, and XMP, IPTC and comments, which can
 *   repeat it). The camera, date and orientation stay, so an app can still show "taken on".
 * - `all`: everything but what drawing the picture needs (colour profile, JFIF/Adobe headers).
 *   A JPEG's orientation is kept in a minimal EXIF block so the photo still stands up the right way.
 *
 * JPEG, PNG and WebP are cleaned; other types come back as they are.
 */

export type MetadataLevel = 'keep' | 'location' | 'all';

/** The bytes with metadata removed, or the same array when there was nothing to remove. */
export function stripMetadata(bytes: Uint8Array, type: string, level: MetadataLevel): Uint8Array {
	if (level === 'keep') return bytes;
	if (type === 'image/jpeg') return stripJpeg(bytes, level);
	if (type === 'image/png') return stripPng(bytes);
	if (type === 'image/webp') return stripWebp(bytes);
	return bytes;
}

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const u16 = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];

function concat(parts: Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out;
}

/* ---------- JPEG ---------- */

/** Segments that drawing needs: JFIF (APP0), ICC profile (APP2), Adobe colour transform (APP14). */
const JPEG_KEEP_ALL = new Set([0xe0, 0xe2, 0xee]);

export function stripJpeg(b: Uint8Array, level: 'location' | 'all'): Uint8Array {
	if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return b;
	const parts: Uint8Array[] = [b.subarray(0, 2)];
	let orientation = 1;
	let changed = false;
	let at = 2;
	while (at + 4 <= b.length) {
		if (b[at] !== 0xff) return b; // Not a segment where one should be: leave the file alone.
		const marker = b[at + 1];
		if (marker === 0xff) {
			at++;
			continue;
		}
		// Start of scan: the picture data runs to the end.
		if (marker === 0xda || marker === 0xd9) {
			parts.push(b.subarray(at));
			at = b.length;
			break;
		}
		if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
			parts.push(b.subarray(at, at + 2));
			at += 2;
			continue;
		}
		const length = u16(b, at + 2);
		const end = at + 2 + length;
		if (length < 2 || end > b.length) return b;
		const segment = b.subarray(at, end);
		const payload = b.subarray(at + 4, end);
		const app = marker >= 0xe0 && marker <= 0xef;
		const isExif = marker === 0xe1 && ascii(payload, 0, 6) === 'Exif\0\0';
		if (isExif) {
			const o = exifOrientation(payload.subarray(6));
			if (o) orientation = o;
		}
		let keep: boolean;
		if (level === 'all') keep = !(app || marker === 0xfe) || JPEG_KEEP_ALL.has(marker);
		else keep = !(marker === 0xfe || marker === 0xed || (marker === 0xe1 && !isExif));
		if (!keep) {
			changed = true;
		} else if (isExif && level === 'location') {
			const copy = segment.slice();
			if (removeGps(copy.subarray(10))) changed = true;
			parts.push(copy);
		} else parts.push(segment);
		at = end;
	}
	if (!changed) return b;
	// After JFIF's APP0 when there is one: it has to come first.
	if (level === 'all' && orientation !== 1) parts.splice(parts[1]?.[1] === 0xe0 ? 2 : 1, 0, orientationSegment(orientation));
	return concat(parts);
}

type Tiff = { le: boolean; get16: (at: number) => number; get32: (at: number) => number; ok: boolean };

function tiff(t: Uint8Array): Tiff {
	const le = t[0] === 0x49 && t[1] === 0x49;
	const be = t[0] === 0x4d && t[1] === 0x4d;
	const get16 = (at: number) => (at + 2 > t.length ? 0 : le ? t[at] | (t[at + 1] << 8) : (t[at] << 8) | t[at + 1]);
	const get32 = (at: number) =>
		at + 4 > t.length ? 0 : le ? (t[at] | (t[at + 1] << 8) | (t[at + 2] << 16) | (t[at + 3] << 24)) >>> 0 : ((t[at] << 24) | (t[at + 1] << 16) | (t[at + 2] << 8) | t[at + 3]) >>> 0;
	return { le, get16, get32, ok: (le || be) && get16(2) === 42 };
}

/** The orientation tag (0x0112) in IFD0, or 0. */
function exifOrientation(t: Uint8Array): number {
	const x = tiff(t);
	if (!x.ok) return 0;
	const ifd = x.get32(4);
	const n = x.get16(ifd);
	for (let k = 0; k < n; k++) {
		const e = ifd + 2 + k * 12;
		if (x.get16(e) === 0x0112) {
			const v = x.get16(e + 8);
			return v >= 1 && v <= 8 ? v : 0;
		}
	}
	return 0;
}

const TYPE_BYTES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

/** Blanks the GPS IFD (its entries and the values they point at) in place. True when there was one. */
export function removeGps(t: Uint8Array): boolean {
	const x = tiff(t);
	if (!x.ok) return false;
	const ifd = x.get32(4);
	const n = x.get16(ifd);
	for (let k = 0; k < n; k++) {
		const e = ifd + 2 + k * 12;
		if (x.get16(e) !== 0x8825) continue;
		const gps = x.get32(e + 8);
		const count = x.get16(gps);
		if (!gps || gps + 2 + count * 12 + 4 > t.length) return false;
		for (let g = 0; g < count; g++) {
			const ge = gps + 2 + g * 12;
			const size = (TYPE_BYTES[x.get16(ge + 2)] ?? 1) * x.get32(ge + 4);
			if (size > 4) {
				const at = x.get32(ge + 8);
				if (at + size <= t.length) t.fill(0, at, at + size);
			}
		}
		t.fill(0, gps, gps + 2 + count * 12 + 4);
		return true;
	}
	return false;
}

/** A minimal EXIF APP1 that only says which way up the photo is. */
function orientationSegment(orientation: number): Uint8Array {
	// "Exif\0\0", then big-endian TIFF: header, IFD0 at 8 with one SHORT entry, no next IFD.
	const tiffBytes = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0];
	const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiffBytes];
	const length = payload.length + 2;
	return new Uint8Array([0xff, 0xe1, length >> 8, length & 0xff, ...payload]);
}

/* ---------- PNG ---------- */

/** Text and EXIF chunks (where camera data, XMP and location live) and the save time. */
const PNG_DROP = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);

export function stripPng(b: Uint8Array): Uint8Array {
	if (b.length < 8 || b[0] !== 0x89 || ascii(b, 1, 3) !== 'PNG') return b;
	const parts: Uint8Array[] = [b.subarray(0, 8)];
	let changed = false;
	let at = 8;
	while (at + 12 <= b.length) {
		const length = ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
		const end = at + 12 + length;
		if (end > b.length) return b;
		const type = ascii(b, at + 4, 4);
		if (PNG_DROP.has(type)) changed = true;
		else parts.push(b.subarray(at, end));
		at = end;
		if (type === 'IEND') break;
	}
	if (!changed) return b;
	if (at < b.length) parts.push(b.subarray(at));
	return concat(parts);
}

/* ---------- WebP ---------- */

export function stripWebp(b: Uint8Array): Uint8Array {
	if (b.length < 20 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return b;
	const parts: Uint8Array[] = [];
	let changed = false;
	let at = 12;
	while (at + 8 <= b.length) {
		const size = (b[at + 4] | (b[at + 5] << 8) | (b[at + 6] << 16) | (b[at + 7] << 24)) >>> 0;
		const end = Math.min(b.length, at + 8 + size + (size & 1));
		const fourcc = ascii(b, at, 4);
		if (fourcc === 'EXIF' || fourcc === 'XMP ') changed = true;
		else if (fourcc === 'VP8X') {
			const copy = b.slice(at, end);
			copy[8] &= ~0x0c; // The EXIF and XMP flags.
			parts.push(copy);
		} else parts.push(b.subarray(at, end));
		at = end;
	}
	if (!changed) return b;
	const body = concat(parts);
	const size = body.length + 4;
	const header = new Uint8Array([0x52, 0x49, 0x46, 0x46, size & 0xff, (size >> 8) & 0xff, (size >> 16) & 0xff, (size >>> 24) & 0xff, 0x57, 0x45, 0x42, 0x50]);
	return concat([header, body]);
}
