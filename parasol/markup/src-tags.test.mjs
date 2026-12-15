// The dev server's source tags (src-tags.mjs): elements and kit components get `data-parasol-src`.
import { describe, expect, it } from 'vitest'
import { compile } from 'svelte/compiler'
import { lineIndex, srcTags, tagSource } from './src-tags.mjs'
import { markup } from './vite.mjs'

const REPO = '/repo'
const APP = '/repo/apps/web/src/Thing.svelte'

const tag = (src, file = APP) => tagSource(src, file, REPO)?.code ?? null

describe('tagSource', () => {
	it('tags every element with its file from the repo root and its line', () => {
		const out = tag('<div>\n\t<span>hi</span>\n</div>\n<p\n  class="x">a</p>')
		expect(out).toBe('<div data-parasol-src="apps/web/src/Thing.svelte:1">\n\t<span data-parasol-src="apps/web/src/Thing.svelte:2">hi</span>\n</div>\n<p data-parasol-src="apps/web/src/Thing.svelte:4"\n  class="x">a</p>')
	})

	it('goes into blocks, snippets and component children', () => {
		const src = [
			'<script>import Local from "./Local.svelte"</script>',
			'{#if a}<b>1</b>{:else}<i>2</i>{/if}',
			'{#each xs as x}<li>{x}</li>{:else}<em>none</em>{/each}',
			'{#await p}<u>wait</u>{:then v}<s>{v}</s>{/await}',
			'{#snippet row()}<td>r</td>{/snippet}',
			'<Local><mark>in</mark></Local>',
		].join('\n')
		const out = tag(src)
		for (const t of ['b', 'i', 'li', 'em', 'u', 's', 'td', 'mark']) expect(out).toMatch(new RegExp(`<${t} data-parasol-src="apps/web/src/Thing.svelte:\\d"`))
		// An app's own component isn't the kit's: no tag at its call site.
		expect(out).toContain('<Local>')
	})

	it('tags kit components at the call site, by name and by namespace', () => {
		const src = [
			'<script lang="ts">',
			"\timport { Button } from '@parasolui/ui/button'",
			"\timport * as Dialog from '@parasolui/ui/dialog'",
			"\timport Panel from '../../../packages/ui/src/components/panel/panel.svelte'",
			"\timport Mine from './Mine.svelte'",
			'</script>',
			'<Button>Go</Button>',
			'<Dialog.Content><Panel /></Dialog.Content>',
			'<Mine />',
		].join('\n')
		const out = tag(src)
		expect(out).toContain('<Button data-parasol-src="apps/web/src/Thing.svelte:7">')
		expect(out).toContain('<Dialog.Content data-parasol-src="apps/web/src/Thing.svelte:8">')
		expect(out).toContain('<Panel data-parasol-src="apps/web/src/Thing.svelte:8" />')
		expect(out).toContain('<Mine />')
	})

	it("names a kit file from the repo root, and a kit file's relative imports of the kit are the kit's", () => {
		const src = "<script>import { Button } from '../components/button/index.js'</script>\n<Button />"
		const out = tag(src, '/repo/packages/ui/src/markup/Markup.svelte')
		expect(out).toContain('<Button data-parasol-src="packages/ui/src/markup/Markup.svelte:2" />')
	})

	it('leaves head-only tags, existing tags and broken files alone', () => {
		expect(tag('<svelte:head><title>x</title><meta name="a" /></svelte:head>')).toBeNull()
		expect(tag('<div data-parasol-src="kept:1"></div>')).toBeNull()
		expect(tag('<div {#if}')).toBeNull()
	})

	it('still compiles, and keeps a sourcemap back to the original lines', () => {
		const src = '<script lang="ts">let n: number = 1</script>\n<button onclick={() => n++}>{n}</button>'
		const r = tagSource(src, APP, REPO)
		expect(() => compile(r.code, { filename: APP, dev: true })).not.toThrow()
		expect(r.map.mappings.length).toBeGreaterThan(0)
	})
})

describe('srcTags preprocessor', () => {
	it('skips node_modules and files that are not .svelte', () => {
		const p = srcTags({ repo: REPO })
		expect(p.markup({ content: '<div></div>', filename: '/repo/node_modules/x/A.svelte' })).toBeUndefined()
		expect(p.markup({ content: '<div></div>', filename: '/repo/a.md' })).toBeUndefined()
		expect(p.markup({ content: '<div></div>', filename: APP }).code).toContain('data-parasol-src')
	})
})

describe('markup() and the tags', () => {
	const preprocessorAfter = (command, opts) => {
		const plugin = markup(opts)
		plugin.config({ root: process.cwd() }, { command })
		return plugin.api.sveltePreprocess
	}
	it('adds them on the dev server only, never in a build or under Vitest', () => {
		const vitest = process.env.VITEST
		try {
			delete process.env.VITEST
			expect(preprocessorAfter('serve')?.name).toBe('parasol-src-tags')
			expect(preprocessorAfter('build')).toBeUndefined()
						expect(preprocessorAfter('serve', { srcTags: false })).toBeUndefined()
		} finally {
			process.env.VITEST = vitest
		}
		expect(preprocessorAfter('serve')).toBeUndefined()
	})
})

describe('lineIndex', () => {
	it('maps offsets to 1-based lines', () => {
		const at = lineIndex('a\nbc\n\nd')
		expect([at(0), at(1), at(2), at(4), at(5), at(6)]).toEqual([1, 1, 2, 2, 3, 4])
	})
})
