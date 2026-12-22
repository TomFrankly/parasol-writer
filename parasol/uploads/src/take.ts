/**
 * The one way files come in. A drop, a paste or a file picker hands its event (or input) to
 * `takeFiles` with a rule saying which kinds it wants, and gets back only clean files:
 *
 * 1. at most `maxFiles` of them, none empty;
 * 2. each one's real type read from its bytes, and turned away unless a wanted kind takes it;
 * 3. within the kind's size limit (and the rule's);
 * 4. cleaned: SVG cleaned with DOMPurify, JSON parsed, photo metadata stripped;
 * 5. renamed safely, with the extension of what it really is.
 *
 * Files fetched from the web (`cleanFile`) go through the same steps.
 *
 * With `others: 'keep'`, a file no wanted kind takes is kept as it is instead (a folder of
 * notes keeps any file dropped in), typed `application/octet-stream` so it is never opened as
 * a page, under a safe name and within `OTHERS_MAX_BYTES`. A file whose name claims a kind
 * the checks know (`photo.png`, `report.pdf`) must still really be one.
 */
import { extensionOf, formatBytes, kindOf, matchKind, type KindName, type UploadKind } from './kinds';
import { stripMetadata, type MetadataLevel } from './metadata';
import { ALIASES, EXTENSION, looksLikeSvg, SNIFF_BYTES, sniffType, type SniffedType } from './sniff';
import { bytesOf, textOf } from './read';

export type UploadRule = {
	/** The kinds this upload point takes. */
	kinds: readonly (KindName | UploadKind)[];
	/** The most files one drop, paste or pick may add. The rest are turned away. */
	maxFiles?: number;
	/** A size limit lower than the kinds' own. */
	maxBytes?: number;
	/** What photo metadata to strip. Default `location`. */
	metadata?: MetadataLevel;
	/**
	 * What happens to a file none of `kinds` takes. `refuse` (the default) turns it away. `keep`
	 * keeps it as it is, typed `application/octet-stream` (downloaded, never opened as a page),
	 * under a safe name and at most `OTHERS_MAX_BYTES` (or `maxBytes`); a file whose name claims a
	 * kind the checks know but whose bytes aren't that kind is still turned away.
	 */
	others?: 'keep' | 'refuse';
};

/** The largest file `others: 'keep'` keeps: 2 GB (2,000,000,000 bytes, as formatBytes and Finder count). */
export const OTHERS_MAX_BYTES = 2 * 1000 * 1000 * 1000;

/**
 * Extensions that say what a file is, and the types its bytes may then be: a `.png` must be a
 * PNG. Built from each type's usual extension and its other names, plus the documents that are
 * zips inside.
 */
const CLAIMS: ReadonlyMap<string, readonly SniffedType[]> = (() => {
	const map = new Map<string, SniffedType[]>();
	const add = (ext: string, type: SniffedType) => map.set(ext, [...(map.get(ext) ?? []), type]);
	for (const [type, ext] of Object.entries(EXTENSION) as [SniffedType, string][]) {
		if (type === 'text/plain') continue;
		add(ext, type);
		for (const alias of ALIASES[type] ?? []) add(alias, type);
	}
	add('json', 'text/plain');
	for (const ext of ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'epub', 'pages', 'numbers', 'key', 'sketch', 'fig', 'xd']) add(ext, 'application/zip');
	return map;
})();

/** What a claimed extension is called in a message, with its article: "a PNG", "an MP3". */
function claimLabel(ext: string): string {
	const label = ext === 'jpg' || ext === 'jpe' || ext === 'jfif' ? 'JPEG' : ext.toUpperCase();
	// Said letter by letter: "an" before a letter whose name starts with a vowel sound.
	return `${/^[AEFHILMNORSX]/.test(label) ? 'an' : 'a'} ${label}`;
}

export type RejectReason = 'type' | 'size' | 'count' | 'empty' | 'unsafe' | 'unreadable';
export type Rejection = { name: string; reason: RejectReason; message: string };
export type Upload = { files: File[]; rejected: Rejection[] };

/** Anything files arrive on: a drop or paste event, a file input (or its change event), a list. */
export type FileSource = Event | DataTransfer | FileList | readonly Blob[] | HTMLInputElement | null | undefined;

const isInput = (x: unknown): x is HTMLInputElement => typeof HTMLInputElement !== 'undefined' && x instanceof HTMLInputElement;

/**
 * The files on a source, read at once. A drop's files are only there while its event runs, so
 * this is the synchronous part of `takeFiles`. A file input is cleared afterwards, so picking the
 * same file again still counts as a change.
 */
function filesOn(source: FileSource): File[] {
	if (!source) return [];
	if (Array.isArray(source)) return source.map((b, i) => (b instanceof File ? b : new File([b], `file-${i + 1}`, { type: b.type })));
	if (typeof FileList !== 'undefined' && source instanceof FileList) return [...source];
	if (typeof DataTransfer !== 'undefined' && source instanceof DataTransfer) return [...source.files];
	if (isInput(source)) {
		const list = [...(source.files ?? [])];
		source.value = '';
		return list;
	}
	const e = source as Event & { dataTransfer?: DataTransfer | null; clipboardData?: DataTransfer | null };
	if (e.dataTransfer) return [...e.dataTransfer.files];
	if (e.clipboardData) return [...e.clipboardData.files];
	if (isInput(e.currentTarget)) return filesOn(e.currentTarget);
	if (isInput(e.target)) return filesOn(e.target);
	return [];
}

/** Whether a transfer carries files: its types say so, or (once dropped) it has some. */
function hasFiles(t: DataTransfer | null | undefined): boolean {
	if (!t) return false;
	return Array.from(t.types ?? []).includes('Files') || (t.files?.length ?? 0) > 0;
}

/** Whether a drag carries files (for drag-over styling; the files themselves can't be read yet). */
export function dragHasFiles(e: DragEvent): boolean {
	return hasFiles(e.dataTransfer);
}

/** Whether a paste carries files, without reading them. */
export function pasteHasFiles(e: ClipboardEvent): boolean {
	return hasFiles(e.clipboardData);
}

/**
 * The files on `source` that `rule` takes, cleaned, and why the others were turned away.
 * Call it straight from the event handler: the files are read before the first await.
 */
export async function takeFiles(source: FileSource, rule: UploadRule): Promise<Upload> {
	const all = filesOn(source);
	const max = rule.maxFiles ?? Infinity;
	const rejected: Rejection[] = [];
	if (all.length > max) rejected.push({ name: '', reason: 'count', message: max === 1 ? 'Only one file at a time' : `Only ${max} files at a time` });
	const files: File[] = [];
	for (const file of all.slice(0, max)) {
		const out = await cleanFile(file, file.name, rule);
		if (out instanceof File) files.push(out);
		else rejected.push(out);
	}
	return { files, rejected };
}

/** `takeFiles` for a single file: the first clean one, or null and why. */
export async function takeFile(source: FileSource, rule: UploadRule): Promise<{ file: File | null; rejected: Rejection[] }> {
	const { files, rejected } = await takeFiles(source, rule);
	return { file: files[0] ?? null, rejected: files.length ? [] : rejected };
}

const reject = (name: string, reason: RejectReason, message: string): Rejection => ({ name, reason, message });

/** One file (or a fetched blob) checked and cleaned, or why it was turned away. */
export async function cleanFile(blob: Blob, name: string, rule: UploadRule): Promise<File | Rejection> {
	const label = name ? `“${name}”` : 'That file';
	if (blob.size === 0) return reject(name, 'empty', `${label} is empty`);
	const kinds = rule.kinds.map(kindOf);
	const keep = rule.others === 'keep';
	const cap = Math.min(rule.maxBytes ?? Infinity, Math.max(...kinds.map((k) => k.maxBytes), keep ? OTHERS_MAX_BYTES : 0));
	if (blob.size > cap) return reject(name, 'size', `${label} is over ${formatBytes(cap)}`);

	let bytes: Uint8Array;
	let type: SniffedType | null;
	try {
		bytes = await bytesOf(blob.slice(0, SNIFF_BYTES));
		type = sniffType(bytes);
		// An SVG can open with a long comment or doctype: look at all of it.
		if ((type === 'text/plain' || type === null) && kinds.some((k) => k.types.includes('image/svg+xml')) && blob.size > SNIFF_BYTES) {
			bytes = await bytesOf(blob);
			if (looksLikeSvg(new TextDecoder().decode(bytes))) type = 'image/svg+xml';
		}
	} catch {
		return reject(name, 'unreadable', `${label} couldn’t be read`);
	}
	// A note may open with "[link]" or with a drawing: a file named as text is text, never read as either.
	if ((type === 'application/json' || type === 'image/svg+xml') && TEXT_NAMES.has(extensionOf(name))) type = 'text/plain';
	const kind = type ? matchKind(kinds, type, name) : null;
	if (!kind && keep) {
		const ext = extensionOf(name);
		const claimed = CLAIMS.get(ext);
		if (claimed && !(type && claimed.includes(type))) return reject(name, 'type', `${label} isn’t really ${claimLabel(ext)} file`);
		const most = Math.min(rule.maxBytes ?? Infinity, OTHERS_MAX_BYTES);
		if (blob.size > most) return reject(name, 'size', `${label} is over ${formatBytes(most)}`);
		return new File([blob], safeName(name, null), { type: 'application/octet-stream', lastModified: blob instanceof File ? blob.lastModified : Date.now() });
	}
	if (!type || !kind) {
		const wanted = kinds.map((k) => k.label ?? k.id).join(', ');
		return reject(name, 'type', `${label} can’t be added here${wanted ? ` (${wanted} only)` : ''}`);
	}
	const limit = Math.min(rule.maxBytes ?? Infinity, kind.maxBytes);
	if (blob.size > limit) return reject(name, 'size', `${label} is over ${formatBytes(limit)}`);

	let body: BlobPart = blob;
	try {
		if (type === 'image/svg+xml') {
			// DOMPurify is fetched with the first SVG, so a page that takes other files never downloads it.
			const { sanitizeSvg } = await import('./svg');
			const clean = sanitizeSvg(await textOf(blob));
			if (!clean) return reject(name, 'unsafe', `${label} couldn’t be read`);
			body = clean;
		} else if (type === 'application/json') {
			JSON.parse(await textOf(blob));
		} else if (type === 'image/jpeg' || type === 'image/png' || type === 'image/webp') {
			const full = bytes.length === blob.size ? bytes : await bytesOf(blob);
			const stripped = stripMetadata(full, type, rule.metadata ?? 'location');
			if (stripped !== full) body = stripped as BlobPart;
		}
	} catch {
		return reject(name, 'unreadable', `${label} couldn’t be read`);
	}
	const mime = type === 'text/plain' ? textType(name) : type;
	return new File([body], safeName(name, kind.extensions ? null : EXTENSION[type]), {
		type: mime,
		lastModified: blob instanceof File ? blob.lastModified : Date.now()
	});
}

/** The names plain text goes by: `.txt`, `.md`, `.csv`, … */
const TEXT_NAMES: ReadonlySet<string> = new Set([EXTENSION['text/plain'], ...(ALIASES['text/plain'] ?? [])]);
const TEXT_TYPES: Record<string, string> = { md: 'text/markdown', markdown: 'text/markdown', csv: 'text/csv', tsv: 'text/tab-separated-values' };
const textType = (name: string) => TEXT_TYPES[extensionOf(name)] ?? 'text/plain';

/** Same-kind extensions a file may keep, by a type's usual extension (a `.jpeg` needn't become `.jpg`, nor a `.m4a` `.mp4`). */
const SAME_KIND: Record<string, readonly string[]> = Object.fromEntries((Object.entries(EXTENSION) as [SniffedType, string][]).map(([type, ext]) => [ext, ALIASES[type] ?? []]));

/**
 * A name safe to show and save: no folders, control characters or characters file systems
 * refuse, at most 120 characters, and (when `ext` is given) the extension of what the file is.
 */
export function safeName(name: string, ext: string | null): string {
	const base = (name.split(/[\\/]/).pop() ?? '')
		// eslint-disable-next-line no-control-regex
		.replace(/[\u0000-\u001f\u007f<>:"|?*‪-‮⁦-⁩]/g, '')
		.replace(/^[\s.]+|[\s.]+$/g, '');
	const current = extensionOf(base);
	let stem = current ? base.slice(0, -(current.length + 1)) : base;
	stem = stem.slice(0, 100) || 'file';
	const keep = !ext || current === ext || (SAME_KIND[ext] ?? []).includes(current);
	const finalExt = keep ? current : ext;
	return finalExt ? `${stem}.${finalExt}` : stem;
}

/** The message for a set of rejections: the one reason, or a count. Null when there are none. */
export function rejectionMessage(rejected: readonly Rejection[]): string | null {
	if (rejected.length === 0) return null;
	if (rejected.length === 1) return rejected[0].message;
	const count = rejected.find((r) => r.reason === 'count');
	const files = rejected.filter((r) => r.reason !== 'count');
	if (files.length === 0) return count!.message;
	const one = files.length === 1 ? files[0].message : `${files.length} files couldn’t be added`;
	return count ? `${count.message}. ${one}` : one;
}
