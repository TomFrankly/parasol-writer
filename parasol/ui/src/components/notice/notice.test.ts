// Notice: a rounded box by default, or a bar across the pane's full width.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/svelte'
import { createRawSnippet } from 'svelte'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Notice from './notice.svelte'

afterEach(cleanup)

const source = readFileSync(resolve(__dirname, 'notice.svelte'), 'utf8')
const text = createRawSnippet(() => ({ render: () => '<span>Offline.</span>' }))
const notice = (c: HTMLElement) => c.querySelector<HTMLElement>('.parasol-notice')!

describe('Notice variant', () => {
	it('is a box unless asked', () => {
		const { container } = render(Notice, { children: text })
		expect(notice(container).dataset.variant).toBe('box')
	})

	it('takes bar: full width, square, a rule under it, its start set by inset', () => {
		const { container } = render(Notice, { children: text, variant: 'bar', inset: '26px' })
		const el = notice(container)
		expect(el.dataset.variant).toBe('bar')
		expect(el.style.getPropertyValue('--parasol-notice-inset')).toBe('26px')
		expect(source).toMatch(/\[data-variant='bar'\] \{\s*margin: 0;\s*border-radius: 0;\s*padding-inline-start: var\(--parasol-notice-inset, var\(--parasol-page-pad\)\)/)
	})
})
