/**
 * What the keyboard toolbar (KeyboardToolbar.svelte) does: each tool's command, run on the page
 * the way its key or menu would, and whether it applies where the caret is. Kept apart from the
 * component so it can be tested without a touch screen.
 *
 * A tool runs the editor's own commands, never a copy: Indent and Outdent are the page's Tab and
 * Shift+Tab (a list row, a nested block or code each take them their own way), Undo and Redo the
 * history's, Move up and Move down the block grip's.
 */
import { TextSelection, type EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import type { SlashItem } from '../core/extension';
import { commandsOf, slashItemsOf } from '../core/runtime';
import { blockKind, blockPosAt, turnBlocksInto, turnIntoFor, type BlockKind } from '../extensions/block-commands';
import { toggle, type MarkName } from '../extensions/marks';

/** The marks the toolbar sets, in the format bar's order. */
export const TOOLBAR_MARKS: { name: MarkName; label: string; icon: string }[] = [
	{ name: 'strong', label: 'Bold', icon: 'lucide:bold' },
	{ name: 'em', label: 'Italic', icon: 'lucide:italic' },
	{ name: 'underline', label: 'Underline', icon: 'lucide:underline' },
	{ name: 'strikethrough', label: 'Strikethrough', icon: 'lucide:strikethrough' },
	{ name: 'code', label: 'Code', icon: 'lucide:code' },
];

/** Whether a mark is on where the caret is (the next letter typed gets it) or over the whole selection. */
export function markActive(state: EditorState, name: MarkName): boolean {
	const type = state.schema.marks[name];
	if (!type) return false;
	const { from, to, empty, $from } = state.selection;
	if (empty) return !!type.isInSet(state.storedMarks ?? $from.marks());
	return state.doc.rangeHasMark(from, to, type);
}

/** Toggles a mark on the selection, or on what's typed next. */
export const toggleMark = (view: EditorView, name: MarkName) => toggle(name)(view.state, view.dispatch, view);

/** The block kinds Turn into offers on this page. */
export const turnKinds = (state: EditorState) => turnIntoFor(state.schema, slashItemsOf(state).map((item) => item.id));

/** What the caret's block is now, in Turn into's ids (null for a picture or a divider). */
export function caretKind(state: EditorState): BlockKind | null {
	const $from = state.selection.$from;
	for (let d = $from.depth; d > 0; d--) {
		const kind = blockKind($from.node(d));
		if (kind) return kind;
	}
	return null;
}

/**
 * Turns the caret's block into another kind, as the block menu's Turn into does, and keeps the
 * caret where it was in the text (the block menu's turn leaves it elsewhere), so typing goes on.
 */
export function turnInto(view: EditorView, kind: BlockKind): boolean {
	const { state } = view;
	const at = blockPosAt(state);
	if (at < 0) return false;
	const offset = state.selection.head - at - 1;
	return turnBlocksInto([at], kind)(state, (tr) => {
		const node = tr.doc.nodeAt(at);
		if (node?.isTextblock) tr.setSelection(TextSelection.create(tr.doc, at + 1 + Math.max(0, Math.min(offset, node.content.size))));
		view.dispatch(tr);
	}, view);
}

/** A key pressed in the page, run through the editor's own keys (its menus, then its keymaps). */
export function pressKey(view: EditorView, key: string, shift = false): boolean {
	const event = new KeyboardEvent('keydown', { key, code: key, shiftKey: shift, bubbles: true, cancelable: true });
	return !!view.someProp('handleKeyDown', (f) => f(view, event));
}

/** One of the editor's named commands (`history.undo`, `blocks.up`); false where it doesn't apply. */
export function runCommand(view: EditorView, name: string, dry = false): boolean {
	const spec = commandsOf(view.state).get(name);
	if (!spec) return false;
	return spec.run(view.state, dry ? undefined : view.dispatch, view);
}

/** Whether the page has that command at all (no Move up without block handles). */
export const hasCommand = (state: EditorState, name: string) => commandsOf(state).has(name);

/**
 * Types a menu's trigger (`/` or `@`) at the caret so the page's own menu opens, as typing it
 * would. Mid-word it goes after a space, since the menus open only at a line's start or after one.
 * `/` on a line that already has text opens on a new line below (Notion's +), made by the page's
 * own Enter so a list row makes another row.
 */
export function typeTrigger(view: EditorView, trigger: '/' | '@'): boolean {
	const { state } = view;
	const { $from, empty } = state.selection;
	if (!$from.parent.isTextblock || $from.parent.type.spec.code) return false;
	if (!empty) view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, state.selection.to)));
	if (trigger === '/' && $from.parent.content.size > 0) {
		const end = view.state.selection.$from.end();
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end)));
		if (!pressKey(view, 'Enter')) view.dispatch(view.state.tr.split(view.state.selection.from));
	}
	const now = view.state.selection.$from;
	const before = now.parent.textBetween(0, now.parentOffset, undefined, ' ');
	const text = before === '' || /\s$/.test(before) ? trigger : ` ${trigger}`;
	view.dispatch(view.state.tr.insertText(text).scrollIntoView());
	return true;
}

/**
 * Puts a block from the `/` menu at the caret without typing `/`: on a line that already has text
 * it goes on a new line below, as `typeTrigger('/')` does. Returns the kind of file to pick when
 * the block is one (a picture, a video).
 */
export function insertBlock(view: EditorView, item: SlashItem): 'image' | 'video' | null {
	const { $from } = view.state.selection;
	if (!$from.parent.isTextblock || $from.parent.type.spec.code) return null;
	if ($from.parent.content.size > 0) {
		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, view.state.selection.$from.end())));
		if (!pressKey(view, 'Enter')) view.dispatch(view.state.tr.split(view.state.selection.from));
	}
	const run = item.run;
	if (run === 'pick-image' || run === 'pick-video') return run === 'pick-image' ? 'image' : 'video';
	run(view.state, view.dispatch, view);
	return null;
}

/** The `/` menu's blocks, in its order. */
export const blockItems = (state: EditorState): SlashItem[] => slashItemsOf(state);

