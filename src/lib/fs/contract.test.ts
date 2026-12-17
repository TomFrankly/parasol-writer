import { describe, it } from 'vitest'
import { ROOT_FS_CONTRACT } from './contract'
import { MemoryFS } from './memory-fs'

describe.each([
	['MemoryFS', () => new MemoryFS({}, { now: Date.now })],
	['MemoryFS without batch calls', () => new MemoryFS({}, { now: Date.now, batch: false })],
])('RootFS contract: %s', (_, make) => {
	for (const check of ROOT_FS_CONTRACT) it(check.name, () => check.run(make()))
})
