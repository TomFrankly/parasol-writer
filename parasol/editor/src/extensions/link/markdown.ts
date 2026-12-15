/**
 * Links in Markdown: `[text](href)`, and `<https://…>` read as a link to itself. An address is kept
 * as written (`cells.md` stays relative); a script or other scheme a page can't follow leaves the
 * text without a link. An attribute block right after a link, `[text](href){rel="nofollow"}`, is kept
 * on the mark as written (`attributes`: markdown/attributes.ts) and written back after it. One a
 * space away (`[text](href) {rel="nofollow"}more`, an importer's slip) is read too, and written
 * where it belongs: right after the link, the space after it.
 */
import type { MarkdownRules } from '../../core/markdown';
import { attributesAt } from '../../markdown/attributes';
import { keptHref } from '../../markdown/syntax';

const AUTO = /^<((?:https?:|mailto:)[^\s<>]+)>/i;

export const linkMarkdown: MarkdownRules = {
	inline: [
		{
			name: 'link',
			start: '[',
			parse(s, i, md) {
				const link = md.link(s, i);
				if (!link) return null;
				const href = keptHref(link.href);
				const type = md.schema.marks.link;
				// The block right after the link, or one space away; a schema whose link has no `attributes` leaves it text.
				const kept = 'attributes' in (type.spec.attrs ?? {});
				const tight = kept && href ? attributesAt(s, link.end) : null;
				const loose = kept && href && !tight && s[link.end] === ' ' ? attributesAt(s, link.end + 1) : null;
				const block = tight ?? loose;
				const nodes = href ? md.wrap(link.label, type.create(block ? { href, attributes: block.block } : { href })) : md.inline(link.label, md.marks);
				if (loose) nodes.push(md.schema.text(' ', md.marks));
				return { nodes, length: (block?.end ?? link.end) - i };
			},
		},
		{
			name: 'autolink',
			start: '<',
			parse(s, i, md) {
				const m = AUTO.exec(s.slice(i));
				return m ? { nodes: [md.schema.text(m[1], md.schema.marks.link.create({ href: m[1] }).addToSet(md.marks))], length: m[0].length } : null;
			},
		},
	],
	marks: {
		// 0: a link holds every other mark.
		link: { open: '[', close: (mark, md) => `](${md.dest(String(mark.attrs.href))})${typeof mark.attrs.attributes === 'string' ? mark.attrs.attributes : ''}`, rank: 0 },
	},
};
