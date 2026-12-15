/**
 * Mentions: a thing or a date in a page's text, picked from the `@` menu. The node and the dates
 * are in core.ts, inserting in insert.ts; the chip is the page UI's (ui/mention-view.ts). A click
 * on a chip goes to its thing, through the editor's mention source.
 */
import { Plugin, TextSelection, type Command } from 'prosemirror-state';
import type { Extension } from '../../core/extension';
import { mentionMarkdown } from './markdown';
import { servicesOf } from '../../core/runtime';
import { mentionSpec, openMention } from './core';
import { mentionSmartSpace } from './insert';

export * from './core';
export { insertMention, insertMentionLink, mentionSmartSpace } from './insert';

/** A mention goes to its thing (a date has nowhere to go, so it's selected like any atom). */
const mentionClick = () =>
	new Plugin({
		props: {
			handleClickOn(view, _pos, node, _nodePos, event, direct) {
				return direct && node.type.name === 'mention' && !event.shiftKey && openMention(String(node.attrs.id), servicesOf(view.state).mentions);
			},
		},
	});

/**
 * The `/` menu's Mention a page (Notion's name): types the `@` that opens the mention menu, with a
 * space before it when the caret is against a word (the menu opens only at a line's start or after a space).
 */
export const startMention: Command = (state, dispatch) => {
	if (!(state.selection instanceof TextSelection) || !state.selection.$from.parent.isTextblock) return false;
	if (dispatch) {
		const { $from } = state.selection;
		const prev = $from.parentOffset ? $from.parent.textBetween($from.parentOffset - 1, $from.parentOffset, undefined, ' ') : '';
		dispatch(state.tr.insertText(prev && !/\s/.test(prev) ? ' @' : '@').scrollIntoView());
	}
	return true;
};

export const mention: Extension = {
	name: 'mention',
	markdown: mentionMarkdown,
	nodes: { mention: mentionSpec },
	slashItems: () => [{ id: 'mention', group: 'Basic', icon: 'lucide:at-sign', label: 'Mention a page', hint: '@', words: 'mention link page person date reference', aliases: ['link to page'], run: startMention }],
	plugins: () => [
		// 200: after the paste handlers, before the input rules (150), as in the old order: its text input goes first.
		{ plugin: mentionSmartSpace(), priority: 200 },
		// 990: clicks were the view's own props, which run before any plugin's; first among plugins keeps that.
		{ plugin: mentionClick(), priority: 990 },
	],
};
