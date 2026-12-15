// @vitest-environment node
import { describe, expect, it } from 'vitest'
// Through the entry itself, so the test fails if @parasolui/views/core stops loading under Node.
import { hueOf } from './index'

describe('hueOf', () => {
	it('loads from @parasolui/views/core under Node and gives a name the same hue each time', () => {
		expect(hueOf('Todo')).toBe(hueOf('todo'))
		expect(hueOf('Done')).toBe(hueOf('Done'))
		expect(['gray', 'slate', 'brown']).not.toContain(hueOf('anything'))
	})
})
