/**
 * A Word document (.docx) as the editor's document: mammoth turns it into HTML, the HTML is cleaned
 * (html-import.ts: imported HTML is never trusted) and the schema reads it (after Bifocal's
 * docx-import.ts).
 *
 * Parasol UI doesn't carry mammoth (it's large, and only an app that imports Word files needs it): the
 * app installs it and hands over its `convertToHtml`, loaded when a file is picked so it stays out
 * of the app's first load:
 *
 *   const { convertToHtml } = await import('mammoth')
 *   const { doc, warnings } = await importDocx(await file.arrayBuffer(), { schema, convertToHtml })
 *
 * The title is the document's first Heading 1 when it starts with one, taken out of the body;
 * `splitDoc` makes one document per heading.
 */
import type { Node, Schema } from 'prosemirror-model';
import { htmlToDoc } from './html-import';

/** mammoth's `convertToHtml`, as far as it's used here. */
export type ConvertToHtml = (input: { arrayBuffer: ArrayBuffer }, options?: Record<string, unknown>) => Promise<{ value: string; messages: { type: string; message: string }[] }>;

export type DocxImportOptions = {
	schema: Schema;
	convertToHtml: ConvertToHtml;
	/** Options for mammoth (its `styleMap`, say). */
	mammoth?: Record<string, unknown>;
	/** Take a first Heading 1 out of the body as the title. Default true. */
	titleFromHeading?: boolean;
};

export type ImportedDocx = {
	/** The document, cleaned and read by the schema. */
	doc: Node;
	/** The first Heading 1's text when the document starts with one (and `titleFromHeading`), else null. */
	title: string | null;
	/** What mammoth couldn't carry over (styles it doesn't map), for the app to show or log. */
	warnings: string[];
};

/** Reads a .docx file's bytes (see the top of this file). Rejects when mammoth can't read the file. */
export async function importDocx(data: ArrayBuffer, options: DocxImportOptions): Promise<ImportedDocx> {
	const result = await options.convertToHtml({ arrayBuffer: data }, options.mammoth);
	const warnings = result.messages.filter((m) => m.type !== 'info').map((m) => m.message);
	let doc = htmlToDoc(result.value, options.schema);
	let title: string | null = null;
	const first = doc.firstChild;
	if (options.titleFromHeading !== false && first?.type.name === 'heading' && first.attrs.level === 1 && first.textContent.trim()) {
		title = first.textContent.trim();
		const rest: Node[] = [];
		// top-level-ok: the title is the document's first top-level heading
		doc.forEach((node, _, i) => void (i > 0 && rest.push(node)));
		doc = options.schema.topNodeType.createAndFill(null, rest) ?? options.schema.topNodeType.createAndFill()!;
	}
	return { doc, title, warnings };
}

/**
 * A document split at its top-level headings of `level` and above, as Bifocal splits an import into
 * rows: `{ title, doc }` for each, the heading taken out as the title; blocks before the first
 * heading are a part with a null title, left out when there are none.
 */
export function splitDoc(doc: Node, level: number): { title: string | null; doc: Node }[] {
	const schema = doc.type.schema;
	const parts: { title: string | null; blocks: Node[] }[] = [];
	let current: { title: string | null; blocks: Node[] } = { title: null, blocks: [] };
	// top-level-ok: parts split at the document's top-level headings
	doc.forEach((node) => {
		if (node.type.name === 'heading' && node.attrs.level <= level) {
			if (current.title !== null || current.blocks.length) parts.push(current);
			current = { title: node.textContent.trim(), blocks: [] };
		} else current.blocks.push(node);
	});
	if (current.title !== null || current.blocks.length) parts.push(current);
	return parts.map((p) => ({ title: p.title, doc: schema.topNodeType.createAndFill(null, p.blocks) ?? schema.topNodeType.createAndFill()! }));
}
