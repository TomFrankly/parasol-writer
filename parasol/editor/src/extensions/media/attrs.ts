/**
 * Storing a picture's width and caption (width.ts has the sums):
 *
 * - A resize is one undo step ("Resize picture").
 * - A caption typed in one go is one undo step: its first change starts the step ("Caption") and
 *   the rest join it.
 *
 * The undo steps use the history extension's metas.
 */
import { NodeSelection, type Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { atomic, joinStep } from '../history';
import { withPixelWidth } from './align';

/** Sets attributes on the picture (or, with `type`, the block of that type) at `pos`, if it is still one. */
function setAttrs(view: EditorView, pos: number, attrs: Record<string, unknown>, step: (tr: Transaction) => void, type = 'image'): boolean {
	const node = view.state.doc.nodeAt(pos);
	if (!node || node.type.name !== type) return false;
	if (Object.entries(attrs).every(([k, v]) => node.attrs[k] === v)) return false;
	const tr = view.state.tr.setNodeMarkup(pos, null, { ...node.attrs, ...attrs });
	step(tr);
	view.dispatch(tr);
	return true;
}

/** Stores the picture's width (one undo step). */
export const setPictureWidth = (view: EditorView, pos: number, width: number | null): boolean =>
	setAttrs(view, pos, { width }, (tr) => atomic(tr, 'Resize picture'));

/**
 * Stores a width in pixels in the picture's attribute block (one undo step, "Resize picture"): a
 * picture sized in pixels (`{width=300}`) stays in pixels, its height scaled with it.
 */
export function setPicturePixels(view: EditorView, pos: number, px: number): boolean {
	const node = view.state.doc.nodeAt(pos);
	if (!node || node.type.name !== 'image') return false;
	return setAttrs(view, pos, { width: null, attributes: withPixelWidth(node.attrs.attributes, px) }, (tr) => atomic(tr, 'Resize picture'));
}

/** Stores the picture's caption; `join` adds it to the step the caption's first change started. */
export const setPictureCaption = (view: EditorView, pos: number, caption: string | null, join: boolean): boolean =>
	setAttrs(view, pos, { caption }, (tr) => (join ? joinStep(tr) : atomic(tr, 'Caption')));

/** Stores the picture's alt text (one undo step, "Alt text"); '' takes it away. */
export const setPictureAlt = (view: EditorView, pos: number, alt: string): boolean =>
	setAttrs(view, pos, { alt: alt.replace(/\s+/g, ' ').trim() }, (tr) => atomic(tr, 'Alt text'));

/** Stores the address a click on the picture opens (one undo step, "Link"); null takes it away. */
export const setPictureLink = (view: EditorView, pos: number, link: string | null): boolean =>
	setAttrs(view, pos, { link: link?.trim() || null }, (tr) => atomic(tr, link ? 'Link' : 'Remove link'));

/**
 * Stores a video page's caption, the text under its player, kept as its title (`![video](href
 * "caption")`) as a picture's caption is; `join` adds it to the step the caption's first change started.
 */
export const setEmbedCaption = (view: EditorView, pos: number, caption: string | null, join: boolean): boolean =>
	setAttrs(view, pos, { title: caption }, (tr) => (join ? joinStep(tr) : atomic(tr, 'Caption')), 'embed');

/** Puts a copy of the block at `pos` right after it, the copy selected (one undo step, "Duplicate"). */
export function duplicateBlock(view: EditorView, pos: number): boolean {
	const node = view.state.doc.nodeAt(pos);
	if (!node) return false;
	const at = pos + node.nodeSize;
	const tr = view.state.tr.insert(at, node.copy(node.content));
	tr.setSelection(NodeSelection.create(tr.doc, at)).scrollIntoView();
	atomic(tr, 'Duplicate');
	view.dispatch(tr);
	view.focus();
	return true;
}

/** Takes the block at `pos` out of the page (one undo step, `label`). */
export function removeBlock(view: EditorView, pos: number, label = 'Delete'): boolean {
	const node = view.state.doc.nodeAt(pos);
	if (!node) return false;
	const tr = view.state.tr.delete(pos, pos + node.nodeSize).scrollIntoView();
	atomic(tr, label);
	view.dispatch(tr);
	view.focus();
	return true;
}
