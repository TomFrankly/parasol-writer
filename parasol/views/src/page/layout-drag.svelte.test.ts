import { describe, expect, it } from 'vitest'
import { dropOf } from './layout-drag.svelte'

describe('a property drag', () => {
	it('reads where it lands from the zone under the pointer', () => {
		expect(dropOf('group:g2', 1)).toEqual({ to: 'group', group: 'g2', index: 1 })
		expect(dropOf('group:g2')).toEqual({ to: 'group', group: 'g2' })
		for (const to of ['new-group', 'section', 'list', 'hidden'] as const) expect(dropOf(to)).toEqual({ to })
		expect(dropOf('elsewhere')).toBeNull()
	})
})
