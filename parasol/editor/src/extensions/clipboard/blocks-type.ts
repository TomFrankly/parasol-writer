/**
 * The editor's own clipboard type: the copied blocks as ProseMirror JSON, beside the HTML and the
 * text, so a paste back into an editor loses nothing the HTML can't say (a run of rows that starts
 * nested, attributes no `toDOM` writes). Block ids are left out on the way in, so a pasted copy
 * gets new ones (the normalizer's job) instead of repeating the original's.
 *
 * Bifocal's idea (`application/x-bifocal-blocks+json`, src/core/clipboard/bifocal-blocks-mime-codec.ts).
 * A paste from an editor with a different schema (a node it doesn't
 * have) falls back to the HTML.
 */
import type { Node as PMNode, Schema } from 'prosemirror-model';

export const BLOCKS_TYPE = 'application/x-parasol-blocks+json';

type Json = { type: string; attrs?: Record<string, unknown>; content?: Json[]; [k: string]: unknown };

/** The blocks as the clipboard type's text. */
export function encodeBlocks(nodes: readonly PMNode[]): string {
	return JSON.stringify({ v: 1, blocks: nodes.map((n) => n.toJSON()) });
}

/** A block's JSON without its `id`, all the way down (an inline node's `id`, a mention's, is what it points at, so it stays). */
function withoutIds(json: Json, schema: Schema): Json {
	const type = schema.nodes[json.type];
	let attrs = json.attrs;
	if (attrs && type?.isBlock && 'id' in attrs) {
		const { id: _id, ...rest } = attrs;
		attrs = rest;
	}
	return { ...json, ...(attrs ? { attrs } : {}), ...(json.content ? { content: json.content.map((c) => withoutIds(c, schema)) } : {}) };
}

/** The clipboard type's text as blocks of `schema`, or null when it isn't ours or doesn't fit. */
export function decodeBlocks(text: string, schema: Schema): PMNode[] | null {
	if (!text) return null;
	try {
		const data = JSON.parse(text) as { v?: number; blocks?: Json[] };
		if (data.v !== 1 || !Array.isArray(data.blocks) || !data.blocks.length) return null;
		return data.blocks.map((b) => {
			const node = schema.nodeFromJSON(withoutIds(b, schema));
			node.check();
			return node;
		});
	} catch {
		return null;
	}
}
