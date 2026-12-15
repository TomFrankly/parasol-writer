import { describe, expect, it } from 'vitest'
import { inlineHtml, parseMarkdown, safeHref } from './markdown'

describe('chat markdown', () => {
	it('escapes HTML before adding marks', () => {
		expect(inlineHtml('<img src=x onerror=alert(1)> **bold**')).toBe('&lt;img src=x onerror=alert(1)&gt; <strong>bold</strong>')
	})

	it('keeps code spans literal', () => {
		expect(inlineHtml('use `**not bold** <b>` here')).toBe('use <code>**not bold** &lt;b&gt;</code> here')
	})

	it('links only to http(s) and mailto', () => {
		expect(inlineHtml('[ok](https://a.com/x?y=1&z=2)')).toBe(
			'<a href="https://a.com/x?y=1&amp;z=2" target="_blank" rel="noopener noreferrer">ok</a>',
		)
		expect(inlineHtml('[bad](javascript:alert(1))')).not.toContain('href')
		expect(safeHref('data:text/html,hi')).toBeNull()
	})

	it('italic, struck and bold', () => {
		expect(inlineHtml('*a* _b_ ~~c~~ __d__')).toBe('<em>a</em> <em>b</em> <s>c</s> <strong>d</strong>')
		expect(inlineHtml('snake_case_name 2 * 3 * 4')).toBe('snake_case_name 2 * 3 * 4')
	})

	it('reads blocks', () => {
		const blocks = parseMarkdown('# Title\n\nOne\ntwo\n\n- a\n  - a1\n- b\n\n1. x\n2. y\n\n> quoted\n\n---\n\n```ts\nconst a = 1\n```')
		expect(blocks.map((b) => b.type)).toEqual(['h', 'p', 'list', 'list', 'quote', 'hr', 'code'])
		expect(blocks[1]).toEqual({ type: 'p', html: 'One<br>two' })
		const list = blocks[2].type === 'list' ? blocks[2].list : null
		expect(list?.items.map((i) => i.html)).toEqual(['a', 'b'])
		expect(list?.items[0].children?.items[0].html).toBe('a1')
		expect(blocks[3].type === 'list' && blocks[3].list.ordered).toBe(true)
		expect(blocks[6]).toEqual({ type: 'code', lang: 'ts', text: 'const a = 1', open: false })
	})

	it('an unclosed fence (still streaming) is a code block to the end', () => {
		expect(parseMarkdown('```\nline 1\nline 2')).toEqual([{ type: 'code', lang: '', text: 'line 1\nline 2', open: true }])
	})

	it('reads a table with alignment', () => {
		const [table] = parseMarkdown('| Name | Size |\n|:--|--:|\n| a | 1 |\n| b |')
		expect(table).toEqual({ type: 'table', head: ['Name', 'Size'], align: ['left', 'right'], rows: [['a', '1'], ['b', '']] })
	})
})
