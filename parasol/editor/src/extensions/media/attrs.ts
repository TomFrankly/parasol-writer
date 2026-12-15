/**
 * Storing a picture's width and caption (width.ts has the sums):
 *
 * - A resize is one undo step ("Resize picture").
 * - A caption typed in one go is one undo step: its first change starts the step ("Caption") and
 *   the rest join it.
 *
 * The undo steps use the history extension's metas.
 */
import type { Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { atomic, joinStep } from '../history';
import { withPixelWidth } from './align';

/** Sets attributes on the picture at `pos`, if it is still one. */
function setAttrs(view: EditorView, pos: number, attrs: Record<string, unknown>, step: (tr: Transaction) => void): boolean {
	const node = view.state.doc.nodeAt(pos);
	if (!node || node.type.name !== 'image') return false;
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
