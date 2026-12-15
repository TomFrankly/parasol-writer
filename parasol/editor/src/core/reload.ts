/**
 * Taking an edit made elsewhere into the page on show (the file changed on disk, another window
 * saved): `reloadDoc`. Only the blocks that differ are replaced, so the caret and selection stay
 * with the text they were in, the blocks around them keep their ids and their DOM (a picture
 * isn't loaded again), and the scroll doesn't move. `loadDoc` (create.ts) is for another page.
 *
 * Blocks are compared without their ids: a document read from Markdown has none, and one that
 * differs only by ids is the same page, so nothing loads at all.
 */
import { Fragment, Mark, type Node } from 'prosemirror-model';
import { EditorState, TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';

const sameValue = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Two nodes say the same: type, marks, text, children and every attr but a block's `id`. */
export function sameBlock(a: Node, b: Node): boolean {
	if (a === b) return true;
	if (a.type !== b.type || a.childCount !== b.childCount || !Mark.sameSet(a.marks, b.marks)) return false;
	if (a.isText) return a.text === b.text;
	for (const key in a.attrs) if (key !== 'id' && !sameValue(a.attrs[key], b.attrs[key])) return false;
	for (let i = 0; i < a.childCount; i++) if (!sameBlock(a.child(i), b.child(i))) return false;
	return true;
}

/**
 * `next` merged into `was`: the blocks at the top and bottom that say the same are `was`'s own
 * (kept as they are), the ones between come from `next`. `map` takes a position in `was` to where
 * it is in the result. Null when the two say the same throughout.
 */
export function mergeDocs(was: Node, next: Node): { doc: Node; map: (pos: number) => number } | null {
	const most = Math.min(was.childCount, next.childCount);
	let top = 0;
	while (top < most && sameBlock(was.child(top), next.child(top))) top++;
	if (top === was.childCount && top === next.childCount) return null;
	let bottom = 0;
	while (bottom < most - top && sameBlock(was.child(was.childCount - 1 - bottom), next.child(next.childCount - 1 - bottom))) bottom++;

	const blocks: Node[] = [];
	let from = 0;
	for (let i = 0; i < top; i++) (blocks.push(was.child(i)), (from += was.child(i).nodeSize));
	let to = from;
	for (let i = top; i < next.childCount - bottom; i++) (blocks.push(next.child(i)), (to += next.child(i).nodeSize));
	let tail = 0;
	for (let i = was.childCount - bottom; i < was.childCount; i++) (blocks.push(was.child(i)), (tail += was.child(i).nodeSize));
	const doc = was.copy(Fragment.from(blocks));
	// The changed blocks ended here in `was`; what follows moved by the difference.
	const wasTo = was.content.size - tail;
	return { doc, map: (pos) => (pos <= from ? pos : pos >= wasTo ? pos + (to - wasTo) : Math.min(pos, to)) };
}

/**
 * Shows `next` in place of the document on show without calling `onchange`, as an edit made
 * elsewhere to the same page. False when `next` says what's there already (nothing changes, the
 * undo history stays); true when it loaded, with a fresh undo history.
 */
export function reloadDoc(view: EditorView, next: Node): boolean {
	const merged = mergeDocs(view.state.doc, next);
	if (!merged) return false;
	const { doc, map } = merged;
	const { anchor, head } = view.state.selection;
	const at = (pos: number) => doc.resolve(Math.max(0, Math.min(doc.content.size, map(pos))));
	view.updateState(EditorState.create({ doc, plugins: view.state.plugins, selection: TextSelection.between(at(anchor), at(head)) }));
	return true;
}
