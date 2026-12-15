import { describe, expect, it } from 'vitest'
import { crc32, zip } from './zip'

describe('zip', () => {
	it('computes the standard CRC-32', () => {
		expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
	})
	it('writes a stored zip with its directory at the end', async () => {
		const blob = zip([
			{ path: 'Notes/a.md', data: '# A', modified: Date.UTC(2026, 0, 2) },
			{ path: 'b.md', data: 'Héllo' },
		])
		const b = new DataView(await blob.arrayBuffer())
		expect(b.getUint32(0, true)).toBe(0x04034b50)
		const end = b.byteLength - 22
		expect(b.getUint32(end, true)).toBe(0x06054b50)
		expect(b.getUint16(end + 10, true)).toBe(2)
		const dir = b.getUint32(end + 16, true)
		expect(b.getUint32(dir, true)).toBe(0x02014b50)
	})
})
