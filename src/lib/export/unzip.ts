/**
 * A small zip reader: the files in a zip, stored or deflated (what every zip tool and Export
 * write), read from the zip's central directory. Inflating uses the browser's own
 * DecompressionStream, so it needs no library. Zip64 and encrypted zips aren't read.
 */
export type Unzipped = { path: string; data: Uint8Array; modified?: number }

/** The DOS time and date a zip keeps, as ms (local time). */
function fromDos(time: number, date: number): number {
	return new Date(1980 + (date >> 9), ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2).getTime()
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
	const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
	return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Every file in a zip (folders left out), with its path inside it. Throws when it isn't a zip it can read. */
export async function unzip(zip: Blob | Uint8Array): Promise<Unzipped[]> {
	const buf = zip instanceof Uint8Array ? zip : new Uint8Array(await zip.arrayBuffer())
	const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
	// The end record: within the last 64 KB (its comment), read from the end.
	let end = -1
	for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
		if (view.getUint32(i, true) === 0x06054b50) {
			end = i
			break
		}
	}
	if (end < 0) throw new Error('That file isn’t a zip')
	const count = view.getUint16(end + 10, true)
	let at = view.getUint32(end + 16, true)
	const utf8 = new TextDecoder()
	const latin = new TextDecoder('latin1')
	const out: Unzipped[] = []
	for (let n = 0; n < count; n++) {
		if (view.getUint32(at, true) !== 0x02014b50) throw new Error('That zip is damaged')
		const flags = view.getUint16(at + 8, true)
		const method = view.getUint16(at + 10, true)
		const time = view.getUint16(at + 12, true)
		const date = view.getUint16(at + 14, true)
		const size = view.getUint32(at + 20, true)
		const nameLen = view.getUint16(at + 28, true)
		const extraLen = view.getUint16(at + 30, true)
		const commentLen = view.getUint16(at + 32, true)
		const local = view.getUint32(at + 42, true)
		const nameBytes = buf.subarray(at + 46, at + 46 + nameLen)
		const path = (flags & 0x0800 ? utf8 : latin).decode(nameBytes)
		at += 46 + nameLen + extraLen + commentLen
		if (path.endsWith('/')) continue
		if (flags & 1) throw new Error('That zip has a password')
		// The data follows the local header, whose name and extra may differ in length from the central one's.
		const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
		const raw = buf.subarray(start, start + size)
		let data: Uint8Array
		if (method === 0) data = raw.slice()
		else if (method === 8) data = await inflate(raw)
		else throw new Error('That zip uses a kind of compression Parasol Writer can’t read')
		out.push({ path, data, modified: fromDos(time, date) })
	}
	return out
}
