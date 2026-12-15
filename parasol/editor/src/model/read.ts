/**
 * Reading saved JSON into a document without ever losing any of it, and writing it
 * back (`docJSON`).
 *
 * A node the schema can't read (a type it lacks: tables, toggles, callouts, footnotes in a schema without them;
 * a mark it lacks; an older `{ name }` mention) is kept whole as an "unsupported" node holding
 * its JSON: a block (`unsupported_block`) or, inside text, an inline (`unsupported_inline`). The
 * rest of the page opens and edits as usual; `docJSON` writes each kept node back exactly as it
 * was read, so saving never changes what this editor couldn't show. A known block whose content
 * doesn't fit (a code block holding a picture) is kept the same way.
 *
 * Only when the schema has no unsupported nodes (a small preset without extensions/unsupported)
 * does a read drop anything; it then says `readOnly`, and the host must not save (PageEditor
 * opens such a page read-only with a notice).
 *
 * Then the document is normalized (normalize.ts) and given block ids (ids.ts), seeded from the
 * JSON so reading the same JSON twice gives the same document. The seed is only worked out when a
 * block needs an id: a page saved with its ids is never stringified whole.
 *
 * `readNode` takes a document already made (`fromMarkdown(text, schema)`) instead of its JSON: from
 * this schema it skips the JSON round trip and gives the same document `readDoc(node.toJSON())`
 * would, ids included. Pure: no DOM.
 */
import type { Node, Schema } from 'prosemirror-model';
import { Transform } from 'prosemirror-transform';
import { seededIds, withIds } from './ids';
import { isNameMention, migrateJSON, UNSUPPORTED_BLOCK, UNSUPPORTED_INLINE, type Json } from './migrate';
import { markNormal, normalizeTr } from './normalize';

export { UNSUPPORTED_BLOCK, UNSUPPORTED_INLINE } from './migrate';

export type ReadResult = {
	doc: Node;
	/** How many nodes were kept as unsupported. */
	kept: number;
	/** Something couldn't be kept (no unsupported nodes in this schema): show it, but don't save it. */
	readOnly: boolean;
};

const isJson = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A document from saved JSON: an empty page for none, and every node kept (above). */
export function readDoc(schema: Schema, json: unknown, makeId?: () => string): ReadResult {
	const empty = (): ReadResult => ({ doc: finish(schema.topNodeType.create(null, []), makeId ?? seededIds('')), kept: 0, readOnly: false });
	if (!json) return empty();
	if (!isJson(json) || json.type !== schema.topNodeType.name) return { ...empty(), readOnly: true };
	const reader = new Reader(schema);
	const migrated = migrateJSON(json, schema);
	const blocks: Node[] = [];
	for (const child of migrated.content ?? []) {
		const node = reader.block(child);
		if (node) blocks.push(node);
	}
	let doc: Node;
	try {
		doc = finish(schema.topNodeType.create(migrated.attrs ?? null, blocks), makeId ?? lazyIds(() => JSON.stringify(json)));
		doc.check();
	} catch (e) {
		console.warn('[editor] a saved document could not be read; it opens read-only:', e);
		return { ...empty(), kept: reader.kept, readOnly: true };
	}
	return { doc, kept: reader.kept, readOnly: reader.lost };
}

/**
 * A document already made, read as `readDoc(schema, node.toJSON())` would read it, without the
 * round trip when it is of this schema: only normalized and given ids (seeded as its JSON would
 * seed them, and only if a block needs one). From another schema it goes through its JSON.
 */
export function readNode(schema: Schema, node: Node, makeId?: () => string): ReadResult {
	if (node.type !== schema.topNodeType) return readDoc(schema, node.toJSON(), makeId);
	try {
		const doc = finish(node, makeId ?? lazyIds(() => JSON.stringify(node.toJSON())));
		doc.check();
		return { doc, kept: 0, readOnly: false };
	} catch {
		return readDoc(schema, node.toJSON(), makeId);
	}
}

/** True for a ProseMirror node (a document handed over as made, not as JSON). */
export const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && typeof (v as Node).toJSON === 'function' && typeof (v as Node).type === 'object' && !!(v as Node).type?.schema;

/** `seededIds(seed())`, with the seed only worked out when the first id is asked for. */
function lazyIds(seed: () => string): () => string {
	let make: (() => string) | undefined;
	return () => (make ??= seededIds(seed()))();
}

/** Normalized, with block ids; marked as normal, so an editor's first change needn't check the whole page again. */
function finish(doc: Node, makeId: () => string): Node {
	const tr = new Transform(doc);
	normalizeTr(tr);
	const done = withIds(tr.doc, makeId);
	markNormal(done);
	return done;
}

class Reader {
	kept = 0;
	lost = false;
	constructor(private schema: Schema) {}

	/** One block: itself if it reads and fits, else kept whole (or dropped, if it can't be kept). */
	block(json: Json): Node | null {
		try {
			const node = this.schema.nodeFromJSON(this.wrapInside(json, false));
			node.check();
			return node;
		} catch {
			return this.keep(json, false);
		}
	}

	/** The JSON with what can't be read inside it wrapped; `inline` says whether it sits in text. */
	private wrapInside(json: Json, inline: boolean): Json {
		if (!isJson(json)) return json;
		if (!this.readable(json)) return this.wrapJSON(json, inline);
		if (!Array.isArray(json.content)) return json;
		const inner = !!this.schema.nodes[json.type!]?.inlineContent;
		return { ...json, content: json.content.map((c) => this.wrapInside(c, inner)) };
	}

	/** Its type and marks are in the schema, and it isn't an older `{ name }` mention. */
	private readable(json: Json): boolean {
		if (!json.type || !this.schema.nodes[json.type] || isNameMention(json)) return false;
		return (json.marks ?? []).every((m) => isJson(m) && typeof m.type === 'string' && !!this.schema.marks[m.type]);
	}

	private wrapJSON(json: Json, inline: boolean): Json {
		const type = inline ? UNSUPPORTED_INLINE : UNSUPPORTED_BLOCK;
		if (!this.schema.nodes[type]) throw new Error(`[editor] no ${type} node to keep a "${json.type}" in`);
		this.kept++;
		return { type, attrs: { json } };
	}

	private keep(json: Json, inline: boolean): Node | null {
		try {
			return this.schema.nodeFromJSON(this.wrapJSON(json, inline));
		} catch {
			this.lost = true;
			return null;
		}
	}
}

/** The saved JSON of a document: `doc.toJSON()` with every kept node written back as it was read. */
export function docJSON(doc: Node): Json {
	const unset = (doc.type.schema.cached.blockAttrDefaults ?? {}) as Record<string, unknown>;
	return unwrap(doc.toJSON() as Json, unset);
}

function unwrap(json: Json, unset: Record<string, unknown>): Json {
	if ((json.type === UNSUPPORTED_BLOCK || json.type === UNSUPPORTED_INLINE) && isJson(json.attrs?.json)) return json.attrs.json as Json;
	let out = json;
	// Attributes every block has (an extension's `blockAttrs`, a colour) aren't saved while unset.
	if (out.attrs && Object.keys(out.attrs).some((k) => k in unset && out.attrs![k] === unset[k] && k !== 'id')) {
		const attrs = Object.fromEntries(Object.entries(out.attrs).filter(([k, v]) => k === 'id' || !(k in unset) || v !== unset[k]));
		const { attrs: _, ...rest } = out;
		out = Object.keys(attrs).length ? { ...rest, attrs } : rest;
	}
	return Array.isArray(out.content) ? { ...out, content: out.content.map((c) => unwrap(c, unset)) } : out;
}

/** The text a kept node shows: its text, or `{{name}}` for an older `{ name }` mention. */
export function keptText(json: unknown): string {
	if (!isJson(json)) return '';
	if (isNameMention(json) || json.type === 'variable') return `{{${String(json.attrs?.name ?? '')}}}`;
	if (typeof json.text === 'string') return json.text;
	const content = (json.content ?? []).filter(isJson);
	// Text runs join as they are; blocks (a table's cells) with a space between.
	return content.map(keptText).filter(Boolean).join(content.some((c) => typeof c.text === 'string') ? '' : ' ');
}
