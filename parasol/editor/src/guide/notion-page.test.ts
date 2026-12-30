// The guide's `openNotionPage`, against a page that takes a change the way Notion does.
import { describe, expect, it } from 'vitest';
import type { NotionBlock, NotionChange } from '../notion';
import { openNotionPage, type Ask } from './notion-page';

const PAGE = '# Plan\n\n<p color="red">\nIn red\n</p>\n\n- One\n- Two\n\n<page url="https://notion.example/1">\nA subpage\n</page>';
function notion(markdown: string) {
	const page = { markdown, sent: [] as NotionChange[] };
	const ask: Ask = async (method, _path, body) => {
		if (method === 'PATCH') {
			const change = body as NotionChange;
			page.sent.push(change);
			if (change.type === 'replace_content') page.markdown = change.replace_content.new_str;
			else for (const { old_str, new_str } of change.update_content.content_updates) {
				if (page.markdown.split(old_str).length !== 2) throw new Error('validation_error');
				page.markdown = page.markdown.replace(old_str, () => new_str);
			}
			if (!page.markdown.includes('<page url')) throw new Error('validation_error');
		}
		return { markdown: page.markdown, truncated: false };
	};
	return { page, ask };
}
const titled = (doc: NotionBlock, title: string): NotionBlock => ({ ...doc, content: [{ ...doc.content![0], content: [{ type: 'text', text: title }] }, ...doc.content!.slice(1)] });

describe('openNotionPage, as the guide has it', () => {
	it('sends nothing for a page that didn’t change, and only the block that did', async () => {
		const { page, ask } = notion(PAGE);
		const { doc, save } = await openNotionPage(ask, 'x');
		await save(doc);
		expect(page.sent).toEqual([]);
		await save(titled(doc, 'The plan'));
		expect(page.sent).toEqual([{ markdown_version: 'v2', type: 'update_content', update_content: { content_updates: [{ old_str: '# Plan', new_str: '# The plan' }] } }]);
		expect(page.markdown).toBe(PAGE.replace('Plan', 'The plan'));
	});

	it('saves one at a time, each from the last answer', async () => {
		const { page, ask } = notion(PAGE);
		const { doc, save } = await openNotionPage(ask, 'x');
		await Promise.all(['A', 'AB', 'ABC'].map((title) => save(titled(doc, title))));
		expect(page.markdown).toBe(PAGE.replace('Plan', 'ABC'));
	});

	it('keeps a subpage that was deleted in the editor', async () => {
		const { page, ask } = notion(PAGE);
		const { doc, save } = await openNotionPage(ask, 'x');
		const without = { ...doc, content: [doc.content!.at(-1)!, ...doc.content!.slice(0, -1)].slice(1) };
		await save(without);
		await save(titled(without, 'New'));
		expect(page.markdown).toBe(PAGE.replace('Plan', 'New'));
	});

	it('keeps what was typed in Notion meanwhile, and gives the page to show when it has other blocks', async () => {
		const { page, ask } = notion(PAGE);
		const { doc, save } = await openNotionPage(ask, 'x');
		page.markdown = page.markdown.replace('In red', 'Still in red');
		expect(await save(titled(doc, 'A'))).toBeNull();
		await save(titled(doc, 'AB'));
		expect(page.markdown).toContain('Still in red');
		page.markdown += '\n\nTyped in Notion';
		const shown = await save(titled(doc, 'ABC'));
		expect(shown!.content!.at(-1)!.content).toEqual([{ type: 'text', text: 'Typed in Notion' }]);
		await save(shown!);
		expect(page.markdown).toContain('Typed in Notion');
	});

	it('saves an emptied page, but for its subpage', async () => {
		const { page, ask } = notion(PAGE);
		await (await openNotionPage(ask, 'x')).save(null);
		expect(page.markdown).toBe('<page url="https://notion.example/1">\nA subpage\n</page>');
	});

	it('keeps a block added in Notion when another save was already waiting', async () => {
		const { page, ask } = notion(PAGE);
		const { doc, save } = await openNotionPage(ask, 'x');
		page.markdown += '\n\nTyped in Notion';
		await Promise.all(['A', 'AB', 'ABC'].map((title) => save(titled(doc, title))));
		expect(page.markdown).toBe(`${PAGE.replace('Plan', 'ABC')}\n\nTyped in Notion`);
	});

	it('joins the page with Notion’s when the text to replace has changed there, and says what it replaced', async () => {
		const { page, ask } = notion(PAGE);
		const replaced: string[] = [];
		const { doc, save } = await openNotionPage(ask, 'x', (theirs) => replaced.push(...theirs));
		page.markdown = `${PAGE.replace('Plan', 'Their plan')}\n\nTyped in Notion`;
		const saves = ['A', 'AB'].map((title) => save(titled(doc, title)));
		expect((await saves[0])!.content!.at(-1)!.content).toEqual([{ type: 'text', text: 'Typed in Notion' }]);
		await saves[1];
		expect(page.markdown).toBe(`${PAGE.replace('Plan', 'AB')}\n\nTyped in Notion`);
		expect(replaced).toEqual(['Their plan']);
	});

	it('goes on saving after one that failed', async () => {
		const { page, ask } = notion(PAGE);
		let down = false;
		const { doc, save } = await openNotionPage((...a) => (down ? Promise.reject(new Error('offline')) : ask(...a)), 'x');
		down = true;
		await expect(save(titled(doc, 'A'))).rejects.toThrow('offline');
		expect(page.markdown).toBe(PAGE);
		down = false;
		await save(titled(doc, 'AB'));
		expect(page.markdown).toBe(PAGE.replace('Plan', 'AB'));
	});
});
