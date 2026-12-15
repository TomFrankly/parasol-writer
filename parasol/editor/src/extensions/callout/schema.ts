/**
 * The callout node: blocks in a bordered box (`> [!NOTE]` or `> [!CALLOUT]` in Markdown). A
 * container (model/blocks.ts) with no head, so its blocks move, nest and select as a quote's do.
 *
 * A plain callout is just the box. Two things it can show, each turned on from the block
 * menu: an `icon` (an icon value, @parasolui/ui/icon-value; the info bubble when turned on) and a
 * `kind`, one of GitHub's five, which puts the kind's name over its blocks, the icon beside it.
 * Its background is the block colour every block has (extensions/color).
 *
 * Reads and writes `<div data-callout="tip" data-callout-icon="…">`, so a copy and paste between
 * pages keeps it.
 */
import type { NodeSpec } from 'prosemirror-model';
import { calloutKind, calloutKindOrNone, CALLOUT_ICONS, CALLOUT_KINDS, kindIcon, type CalloutKind } from '../../markdown/nodes/callout';

export { calloutKind, calloutKindOrNone, CALLOUT_ICONS, CALLOUT_KINDS, kindIcon, type CalloutKind };

export const CALLOUT = 'callout';

/** The name a page shows for each kind (GitHub's). */
export const CALLOUT_LABELS: Record<CalloutKind, string> = { note: 'Note', tip: 'Tip', important: 'Important', warning: 'Warning', caution: 'Caution' };

/** The icon a callout gets when its icon is turned on with no kind: the info bubble. */
export const DEFAULT_CALLOUT_ICON = { type: 'icon', name: 'lucide:info' } as const;

export const calloutLabel = (kind: unknown) => CALLOUT_LABELS[calloutKind(kind)];

/** A callout's icon: an icon value (@parasolui/ui/icon-value), kept as the page holds it. */
export type CalloutIcon = { type: string; [key: string]: unknown };

/**
 * A callout's icon, read from what a page holds: an icon value, or null. A string (older pages)
 * reads as an icon name ("lucide:info") or an emoji.
 */
export function calloutIcon(raw: unknown): CalloutIcon | null {
	if (raw && typeof raw === 'object' && typeof (raw as { type?: unknown }).type === 'string') return raw as CalloutIcon;
	if (typeof raw !== 'string' || !raw.trim()) return null;
	const text = raw.trim();
	return /^[a-z0-9]+(?:-[a-z0-9]+)*:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(text) ? { type: 'icon', name: text } : { type: 'emoji', emoji: text };
}

function readIcon(text: string | null) {
	if (!text) return null;
	try {
		return calloutIcon(JSON.parse(text));
	} catch {
		return null;
	}
}

export const calloutNodes: Record<string, NodeSpec> = {
	[CALLOUT]: {
		content: 'block+',
		group: 'block',
		// Its blocks are blocks as the page's are: they move, nest and select in it (model/blocks.ts).
		container: true,
		defining: true,
		isolating: true,
		attrs: { kind: { default: null }, icon: { default: null } },
		parseDOM: [
			{
				tag: 'div[data-callout]',
				getAttrs: (dom) => {
					const el = dom as HTMLElement;
					const kind = calloutKindOrNone(el.getAttribute('data-callout'));
					// HTML from before icons has a kind and no icon attribute: the kind's icon, as it showed.
					const icon = el.hasAttribute('data-callout-icon') ? readIcon(el.getAttribute('data-callout-icon')) : kind ? kindIcon(kind) : null;
					return { kind, icon };
				},
			},
		],
		toDOM: (node) => {
			const icon = calloutIcon(node.attrs.icon);
			return ['div', { class: 'pm-callout', 'data-callout': calloutKindOrNone(node.attrs.kind) ?? '', 'data-callout-icon': icon ? JSON.stringify(icon) : '' }, 0];
		},
	},
};
