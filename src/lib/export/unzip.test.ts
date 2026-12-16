import { describe, expect, it } from 'vitest'
import { crc32, zip } from './zip'
import { unzip } from './unzip'

const enc = new TextEncoder()
const dec = new TextDecoder()

/** A one-file zip with its file deflated (method 8), as most zip tools write them. */
async function deflatedZip(name: string, text: string): Promise<Uint8Array> {
	const raw = enc.encode(text)
	const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
	const n = enc.encode(name)
	const local = new DataView(new ArrayBuffer(30))
	local.setUint32(0, 0x04034b50, true)
	local.setUint16(6, 0x0800, true)
	local.setUint16(8, 8, true)
	local.setUint32(14, crc32(raw), true)
	local.setUint32(18, packed.length, true)
	local.setUint32(22, raw.length, true)
	local.setUint16(26, n.length, true)
	const dir = new DataView(new ArrayBuffer(46))
	dir.setUint32(0, 0x02014b50, true)
	dir.setUint16(8, 0x0800, true)
	dir.setUint16(10, 8, true)
	dir.setUint32(16, crc32(raw), true)
	dir.setUint32(20, packed.length, true)
	dir.setUint32(24, raw.length, true)
	dir.setUint16(28, n.length, true)
	const dirAt = 30 + n.length + packed.length
	const end = new DataView(new ArrayBuffer(22))
	end.setUint32(0, 0x06054b50, true)
	end.setUint16(8, 1, true)
	end.setUint16(10, 1, true)
	end.setUint32(12, 46 + n.length, true)
	end.setUint32(16, dirAt, true)
	return new Uint8Array(await new Blob([local, n, packed, dir, n, end]).arrayBuffer())
}

describe('unzip', () => {
	it('reads back what Export writes, folders and all', async () => {
		const files = await unzip(zip([{ path: 'Notes/a.md', data: '# A' }, { path: 'b.md', data: 'Héllo' }]))
		expect(files.map((f) => [f.path, dec.decode(f.data)])).toEqual([
			['Notes/a.md', '# A'],
			['b.md', 'Héllo'],
		])
	})
	it('inflates a deflated file', async () => {
		const text = 'Trip notes. '.repeat(50)
		const [f] = await unzip(await deflatedZip('Trip.md', text))
		expect(f.path).toBe('Trip.md')
		expect(dec.decode(f.data)).toBe(text)
	})
	it('says so when the file isn’t a zip', async () => {
		await expect(unzip(enc.encode('# Not a zip'))).rejects.toThrow()
	})
})
