/** The Notion guide's example: a page's text loaded from Notion's API, and each save sent back as one change. */
// #region page
import { mergeDocs } from '@parasolui/editor/merge';
import { answered, changeFor, holds, readNotion, writeNotion, type NotionBlock } from '@parasolui/editor/notion';
import { docJSON, readDoc, schema } from '@parasolui/editor/schema';

/** Sends a request to Notion's API and gives its answer. The token stays on your server. */
export type Ask = (method: 'GET' | 'PATCH', path: string, body?: object) => Promise<{ markdown: string; truncated: boolean }>;

/** `onconflict` gets the words from Notion that a save replaced, when the same text changed in both places. */
export async function openNotionPage(ask: Ask, id: string, onconflict: (theirs: string[]) => void = () => {}) {
	const path = `pages/${id}/markdown`;
	const load = () => ask('GET', `${path}?markdown_version=v2`);
	const got = await load();
	let { doc: base, pieces } = readNotion(got.markdown);
	const doc = base;
	let last: Promise<unknown> = Promise.resolve();
	/** Each time Notion's page replaced the one here: a save already waiting was made from the older one. */
	const moves: { from: NotionBlock; to: NotionBlock }[] = [];

	const read = (page: NotionBlock) => readDoc(schema, page).doc;
	function merge(from: NotionBlock, mine: NotionBlock, theirs: NotionBlock): NotionBlock {
		const { doc, conflicts } = mergeDocs(read(from), read(mine), read(theirs));
		if (conflicts.length) onconflict(conflicts.map((c) => c.theirs.textContent));
		return docJSON(doc) as NotionBlock;
	}
	function show(from: NotionBlock, to: NotionBlock): NotionBlock {
		moves.push({ from, to });
		return (base = to);
	}

	/** Sends what changed. Gives Notion's page when it has blocks this one doesn't. */
	async function send(page: NotionBlock): Promise<NotionBlock | null> {
		const before = pieces.map((p) => p.text);
		const now = writeNotion(page, pieces);
		// Notion refuses a change that leaves out a subpage or a database, so one that was deleted here goes to the end.
		const text = now.map((p) => p.text).join('\n\n');
		for (const { url, text: words } of holds(before.join('\n\n'))) {
			if (!text.includes(`"${url}"`)) now.push({ text: words, keys: [] });
		}
		const change = changeFor(before, now.map((p) => p.text));
		if (!change) return null;
		const { markdown } = await ask('PATCH', path, { markdown_version: 'v2', ...change });
		pieces = answered(now, markdown);
		return pieces.length === now.length ? null : readNotion(markdown).doc;
	}

	async function saveNow(edited: NotionBlock, seen: number): Promise<NotionBlock | null> {
		const page = moves.slice(seen).reduce((mine, { from, to }) => merge(from, mine, to), edited);
		try {
			const theirs = await send(page);
			if (theirs) return show(page, theirs);
			base = page;
			return null;
		} catch {
			// The text to replace has changed in Notion: read the page again, join both and send that.
			const { markdown, truncated } = await load();
			if (truncated) throw new Error('The page is too long to save');
			const theirs = readNotion(markdown);
			const both = merge(base, page, theirs.doc);
			pieces = theirs.pieces;
			return show(page, (await send(both)) ?? both);
		}
	}

	return {
		doc,
		/** Notion left out part of a page this long, so don't save over it. */
		readOnly: got.truncated,
		/** Saves one at a time, since each is made from Notion's last answer. Gives the page to show when Notion's has changed. */
		save(page: NotionBlock | null): Promise<NotionBlock | null> {
			const seen = moves.length;
			const saved = last.then(() => saveNow(page ?? { type: 'doc' }, seen));
			last = saved.catch(() => {});
			return saved;
		},
	};
}
// #endregion
