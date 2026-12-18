/**
 * The page's node views that need the UI kit: a picture (the media extension's view) that a
 * double-click opens in the kit's lightbox (rule 96), its controls' tooltips, the mention chip
 * (mention-view.ts), the page block (page-view.ts) and a callout's kind menu (callout-head.svelte.ts).
 * The `pageViews` extension adds them to an editor; without it pictures have no lightbox or
 * tooltips, mentions are plain chips and a click on a callout's kind steps to the next kind.
 *
 * ImageView dresses the media extension's PictureView, so extensions load without Svelte.
 */
import type { Node } from 'prosemirror-model';
import type { EditorView } from 'prosemirror-view';
import { lightbox } from '@parasolui/ui/lightbox';
import { shellTooltip } from '@parasolui/ui/desktop';
import type { Extension } from '../core/extension';
import { CalloutView } from '../extensions/callout';
import { defaults, type MediaPaths } from '../core/services';
import { EmbedView, PictureView } from '../extensions/media';
import { MentionView } from './mention-view';
import { PageView } from './page-view';
import { calloutMenuHead } from './callout-head.svelte';
import { pictureBar } from './picture-bar.svelte';
import { embedBar } from './embed-bar.svelte';

declare module '../core/options' {
	interface EditorOptions {
		/**
		 * A picture's bar: the kit's ActionBar with Caption, Expand, Link, Copy image and Download
		 * and a ⋯ menu (Alt text, Duplicate, Delete), in place of the lone Caption button; and a
		 * video page's, with Caption, Open in YouTube and a ⋯ menu (Copy link, Duplicate, Delete).
		 * Off by default.
		 */
		pictureBar?: boolean;
	}
}

/**
 * A picture (the media extension's view) that a double-click opens in the kit's lightbox, with
 * tooltips on its controls; with `bar`, the picture's bar (picture-bar.svelte.ts) in place of the
 * lone Caption button.
 */
export class ImageView extends PictureView {
	constructor(node: Node, view: EditorView, getPos: () => number | undefined, paths: MediaPaths = defaults.mediaPaths, bar = false) {
		super(node, view, getPos, paths, {
			picture: (img) => lightbox()(img),
			tip: (el, text) => shellTooltip({ text })(el),
			...(bar && { bar: pictureBar }),
		});
	}
}

export const pageViews: Extension = {
	name: 'page-views',
	requires: ['media', 'mention'],
	nodeViews: ({ schema, services, options }) => ({
		image: (node, view, getPos) => new ImageView(node, view, getPos, services.mediaPaths, !!options.pictureBar),
		// A video page with a caption and its bar, where pictures have theirs.
		...(options.pictureBar && schema.nodes.embed && { embed: (node: Node, view: EditorView, getPos: () => number | undefined) => new EmbedView(node, services.embeds, services.playback, services.mediaPaths, { view, getPos, bar: embedBar }) }),
		mention: (node) => new MentionView(node, services.mentions),
		// A page block, where the editor has them (extensions/page): its page's icon and title, live.
		...(schema.nodes.page && { page: (node: Node) => new PageView(node, services.pages) }),
		// A callout, where the editor has them (extensions/callout): its kind changes from the kit's menu.
		...(schema.nodes.callout && { callout: (node: Node, view: EditorView, getPos: () => number | undefined) => new CalloutView(node, view, getPos, calloutMenuHead) }),
	}),
};
