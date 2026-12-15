/**
 * Callouts in Markdown, the callout extension's `markdown` (extensions/callout):
 * GitHub's alerts, `> [!NOTE]` (TIP, IMPORTANT, WARNING, CAUTION) alone on a quote's first line,
 * then the callout's blocks. The kind reads in any case and is written upper case. A callout with
 * no kind is `> [!CALLOUT]`, as Obsidian reads any `[!word]`. A kind reads with its
 * icon, as GitHub draws it; Markdown keeps no other icon (nor colour, as for every block).
 *
 * Node: `callout` (blocks, `kind`: note, tip, important, warning, caution or null; `icon`).
 */
import type { MarkdownRules } from '../../core/markdown';

/** GitHub's five alert kinds, in GitHub's order. */
export const CALLOUT_KINDS = ['note', 'tip', 'important', 'warning', 'caution'] as const;
export type CalloutKind = (typeof CALLOUT_KINDS)[number];
export const calloutKind = (raw: unknown): CalloutKind => CALLOUT_KINDS.find((k) => k === String(raw ?? '').toLowerCase()) ?? 'note';
/** The kind, or null for a callout with none: anything that isn't one of the five. */
export const calloutKindOrNone = (raw: unknown): CalloutKind | null => CALLOUT_KINDS.find((k) => k === String(raw ?? '').toLowerCase()) ?? null;

/** Each kind's icon, as GitHub draws its alerts (Lucide's closest). */
export const CALLOUT_ICONS: Record<CalloutKind, `lucide:${string}`> = {
	note: 'lucide:info',
	tip: 'lucide:lightbulb',
	important: 'lucide:message-square-warning',
	warning: 'lucide:triangle-alert',
	caution: 'lucide:octagon-alert',
};
/** A kind's icon as a callout's `icon` holds it (an icon value, @parasolui/ui/icon-value). */
export const kindIcon = (kind: CalloutKind) => ({ type: 'icon', name: CALLOUT_ICONS[kind] });

/** `[!NOTE]` and the like (or `[!CALLOUT]`, no kind), alone on a quote's first line. */
export const CALLOUT_HEAD = /^ {0,3}\[!(note|tip|important|warning|caution|callout)\][ \t]*$/i;
const QUOTE = /^ {0,3}>/;
const unquote = (line: string) => line.replace(/^ {0,3}> ?/, '');

export const calloutMarkdown: MarkdownRules = {
	blocks: [
		{
			name: 'callout',
			// 55: before a plain quote (50).
			priority: 55,
			starts: (lines, at) => QUOTE.test(lines[at]) && CALLOUT_HEAD.test(unquote(lines[at])),
			parse(lines, at, md) {
				const inner: string[] = [];
				let i = at;
				for (; i < lines.length && QUOTE.test(lines[i]); i++) inner.push(unquote(lines[i]));
				const head = CALLOUT_HEAD.exec(inner[0])!;
				const body = md.blocks(inner.slice(1));
				const { callout, paragraph } = md.schema.nodes;
				const kind = calloutKindOrNone(head[1]);
				return { node: callout.create({ kind, icon: kind ? kindIcon(kind) : null }, body.length ? body : [paragraph.create()]), lines: i - at };
			},
		},
	],
	write: {
		callout(node, md) {
			const inner = md.blocks(node);
			return [`[!${(calloutKindOrNone(node.attrs.kind) ?? 'callout').toUpperCase()}]`, ...(inner ? inner.split('\n') : [])].map((l) => (l ? `> ${l}` : '>')).join('\n');
		},
	},
};
