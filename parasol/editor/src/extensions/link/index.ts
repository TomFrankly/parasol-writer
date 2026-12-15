/**
 * The link mark: kept only for safe addresses, relative ones as written (href.ts), typed as `[text](url) `, set from the
 * format bar (⌘K opens its field), opened with ⌘-click or Alt+Enter (in the app's own tab, for an address its
 * `linkOpener` takes). A typed web address links itself when a space follows it (autolink.ts, the `autolink` option).
 *
 * The commands are in commands.ts.
 */
import type { EditorView } from 'prosemirror-view';
import type { Extension } from '../../core/extension';
import { linkMarkdown } from './markdown';
import { editLink, linkClickPlugin, linkKeyPlugin, linkRule, openLinkWith, type LinkOpener } from './commands';
import { autolinkRule } from './autolink';
import { linkHoldPlugin } from './hold';
import { keptHref } from './href';
import { brokenLinksPlugin, type LinkTip } from './broken';
import { attributeOf, attributeWords, keptAttributes } from '../../markdown/attributes';

export { keptHref, safeHref } from './href';
export { holdSelection } from './hold';
export { setBrokenLinks, brokenReason, brokenLinksKey, brokenLinksPlugin, BROKEN_LINK, type BrokenLinks, type LinkTip } from './broken';
export { addressIcon, groupSuggestions, looksLikeAddress, matchFor, type LinkSearch, type LinkSuggestion } from './search';
export { editLink, openLink, openLinkWith, openInNewTab, type LinkOpener, linkAround, linkOptionsOf, setLink, setLinkOption, type LinkOption, type LinkOptions } from './commands';

declare module '../../core/options' {
	interface EditorOptions {
		/** Opens the host's link field for the selection (⌘K). Without it, ⌘K goes on to the app. */
		onlinkfield?: (view: EditorView) => void;
		/** A web address typed into text becomes a link when a space follows it (autolink.ts). On unless false. */
		autolink?: boolean;
		/** The tooltip on a broken link's icon (broken.ts): the page UI's tooltip system. */
		brokenLinkTip?: LinkTip;
		/** The app's own pages (commands.ts `LinkOpener`): ⌘-click and Alt+Enter open one in the app's new tab, not the browser's. */
		linkOpener?: LinkOpener;
	}
}

export const link: Extension = {
	name: 'link',
	markdown: linkMarkdown,
	marks: {
		link: {
			/** `attributes`: the link's Markdown attribute block as written, `{rel="nofollow"}` (markdown/attributes.ts), or null. */
			attrs: { href: {}, attributes: { default: null } },
			inclusive: false,
			parseDOM: [
				{
					tag: 'a[href]',
					getAttrs(dom) {
						// javascript:, data: and other schemes stay text.
						const href = keptHref((dom as HTMLElement).getAttribute('href'));
						// The editor's own copy carries the block, so a link cut and pasted keeps its rel.
						return href ? { href, attributes: keptAttributes((dom as HTMLElement).getAttribute('data-attributes')) } : false;
					},
				},
			],
			// Checked again on the way out: a document loaded from saved JSON never went through parseDOM.
			toDOM: (mark) => {
				const block = keptAttributes(mark.attrs.attributes);
				// Its own rel words go after the editor's (a copy keeps nofollow); `data-rel` is for a host's styles.
				const rel = attributeWords(block, 'rel').filter((w) => /^[a-z-]+$/i.test(w) && w !== 'noopener' && w !== 'noreferrer');
				const more = block ? { 'data-attributes': block.trim(), ...(rel.length && { 'data-rel': rel.join(' ') }), ...(attributeOf(block, 'target') === '_blank' && { 'data-target': '_blank' }) } : {};
				return ['a', { href: keptHref(mark.attrs.href) ?? undefined, target: '_blank', rel: ['noopener', 'noreferrer', ...rel].join(' '), ...more }, 0];
			},
		},
	},
	inputRules: ({ options }) => (options.autolink === false ? [linkRule()] : [linkRule(), autolinkRule()]),
	// ⌘K is bound by linkKeyPlugin (commands.ts), which stops the key when it takes it.
	commands: ({ options }) => ({
		'link.edit': { run: editLink(() => options.onlinkfield), label: 'Link', keys: ['Mod-k'] },
		'link.open': { run: openLinkWith(() => options.linkOpener), label: 'Open link', keys: ['Alt-Enter'] },
	}),
	keys: () => ({ 'Alt-Enter': { run: 'link.open' } }),
	// 990: clicks were the view's own props, which run before any plugin's; first among plugins keeps that (before the gap cursor's click).
	plugins: ({ options }) => [
		{ plugin: linkClickPlugin(() => options.linkOpener), priority: 990 },
		// 105: just before the merged keymap (100), where the binding would be.
		{ plugin: linkKeyPlugin(editLink(() => options.onlinkfield)), priority: 105 },
		// 30, beside the other decorations: the text the link field will link, while it has focus (hold.ts).
		{ plugin: linkHoldPlugin(), priority: 30 },
		// 29: links the app marked broken (broken.ts); decorations only, empty until the app sets some.
		{ plugin: brokenLinksPlugin(options.brokenLinkTip), priority: 29 },
	],
};
