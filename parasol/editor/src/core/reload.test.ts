/** reloadDoc: an edit made elsewhere comes in around the caret (core/reload.ts). */
import { TextSelection } from 'prosemirror-state';
import { describe, expect, it } from 'vitest';
import { doc, editorWith, p, type as typeText } from '../testing';
import { mergeDocs, reloadDoc, sameBlock } from './reload';

const blocks = (...texts: string[]) => doc(...texts.map((t) => p(t))).node;
/** The document with every block's id set, as the editor has it after a change. */
const withIds = (view: ReturnType<typeof editorWith>) => {
	typeText(view, '!');
	return view.state.doc;
};

describe('reloadDoc', () => {
	it('changes nothing for a document that differs only by block ids', () => {
		const view = editorWith(doc(p('one'), p('two<>')));
		const had = withIds(view);
		expect(had.child(0).attrs.id).toBeTruthy();
		expect(sameBlock(had, blocks('one', 'two!'))).toBe(true);
		expect(reloadDoc(view, blocks('one', 'two!'))).toBe(false);
		expect(view.state.doc).toBe(had);
	});

	it('keeps the caret in its text when blocks above it change, and the untouched blocks as they were', () => {
		const view = editorWith(doc(p('one'), p('two'), p('three<>'), p('four')));
		const had = withIds(view);
		const caret = view.state.selection.head;
		expect(reloadDoc(view, blocks('ONE and more', 'new', 'two', 'three!', 'four'))).toBe(true);
		expect(view.state.doc.textBetween(0, view.state.doc.content.size, '|')).toBe('ONE and more|new|two|three!|four');
		// Still at the end of "three!", which moved down by what was added above it.
		const { $head } = view.state.selection;
		expect($head.parent.textContent).toBe('three!');
		expect($head.parentOffset).toBe(6);
		expect(view.state.selection.head).toBeGreaterThan(caret);
		// The blocks that say the same are the same nodes, ids and all.
		expect(view.state.doc.child(3)).toBe(had.child(2));
		expect(view.state.doc.child(4)).toBe(had.child(3));
	});

	it('keeps a selection above the change where it was', () => {
		const view = editorWith(doc(p('one'), p('two'), p('three')));
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2, 4)));
		reloadDoc(view, blocks('one', 'two', 'three', 'four'));
		expect([view.state.selection.from, view.state.selection.to]).toEqual([2, 4]);
	});

	it('leaves the caret in the changed block when that block is the one that changed', () => {
		const view = editorWith(doc(p('one'), p('two<>'), p('three')));
		reloadDoc(view, blocks('one', 'two and a half', 'three'));
		expect(view.state.selection.$head.parent.textContent).toBe('two and a half');
	});

	it('maps positions past a change that makes the page shorter', () => {
		const merged = mergeDocs(blocks('one', 'two', 'three'), blocks('one', 'three'))!;
		expect(merged.doc.textBetween(0, merged.doc.content.size, '|')).toBe('one|three');
		// "three" started at 11, now at 6.
		expect(merged.map(11)).toBe(6);
		expect(merged.map(3)).toBe(3);
	});
});
