/**
 * A small zip writer: files stored as they are (no compression), which every unzip tool opens.
 * Notes are text and pictures are already compressed, so storing loses little and needs no library.
 */
const CRC_TABLE = (() => {
	const t = new Uint32Array(256)
	for (let n = 0; n < 256; n++) {
		let c = n
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
		t[n] = c >>> 0
	}
	return t
})()

export function crc32(data: Uint8Array): number {
	let c = 0xffffffff
	for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
	return (c ^ 0xffffffff) >>> 0
}

export type ZipFile = { path: string; data: Uint8Array | string; modified?: number }

/** DOS time and date, as a zip keeps them (local time, 2-second steps). */
function dosTime(ms: number): [number, number] {
	const d = new Date(ms)
	const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)
	const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
	return [time, date]
}

/** The files as one zip. Paths use forward slashes; names are UTF-8. */
export function zip(files: ZipFile[]): Blob {
	const enc = new TextEncoder()
	const parts: Uint8Array[] = []
	const central: Uint8Array[] = []
	let offset = 0
	for (const f of files) {
		const name = enc.encode(f.path)
		const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data
		const crc = crc32(data)
		const [time, date] = dosTime(f.modified ?? Date.now())
		const local = new DataView(new ArrayBuffer(30))
		local.setUint32(0, 0x04034b50, true)
		local.setUint16(4, 20, true)
		local.setUint16(6, 0x0800, true) // UTF-8 names
		local.setUint16(8, 0, true) // stored
		local.setUint16(10, time, true)
		local.setUint16(12, date, true)
		local.setUint32(14, crc, true)
		local.setUint32(18, data.length, true)
		local.setUint32(22, data.length, true)
		local.setUint16(26, name.length, true)
		const head = new DataView(new ArrayBuffer(46))
		head.setUint32(0, 0x02014b50, true)
		head.setUint16(4, 20, true)
		head.setUint16(6, 20, true)
		head.setUint16(8, 0x0800, true)
		head.setUint16(12, time, true)
		head.setUint16(14, date, true)
		head.setUint32(16, crc, true)
		head.setUint32(20, data.length, true)
		head.setUint32(24, data.length, true)
		head.setUint16(28, name.length, true)
		head.setUint32(42, offset, true)
		parts.push(new Uint8Array(local.buffer), name, data)
		central.push(new Uint8Array(head.buffer), name)
		offset += 30 + name.length + data.length
	}
	const size = central.reduce((n, p) => n + p.length, 0)
	const end = new DataView(new ArrayBuffer(22))
	end.setUint32(0, 0x06054b50, true)
	end.setUint16(8, files.length, true)
	end.setUint16(10, files.length, true)
	end.setUint32(12, size, true)
	end.setUint32(16, offset, true)
	return new Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[], { type: 'application/zip' })
}
