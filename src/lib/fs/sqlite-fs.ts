/**
 * A RootFS on a database vault (sqlite-store.ts). The store runs where its database is open: in the
 * browser, a worker (sqlite-worker.ts) that this talks to by message; in tests, in the same thread.
 */
import type { Entry, FileInfo, RootFS, SnapshotEntry } from './types'
import type { SqliteStore } from './sqlite-store'

/** One call to the store: its method's name and arguments. */
export type StoreCall = { [K in keyof SqliteStore]: SqliteStore[K] extends (...a: infer A) => unknown ? { op: K; args: A } : never }[keyof SqliteStore]
export type StorePort = <T>(call: StoreCall) => Promise<T>

/** A port to a store in this thread (tests). */
export const directPort =
	(store: SqliteStore): StorePort =>
	async <T,>(call: StoreCall) =>
		(store[call.op] as (...a: unknown[]) => unknown)(...call.args) as T

export class SqliteFS implements RootFS {
	constructor(private port: StorePort) {}

	list(path: string): Promise<Entry[]> {
		return this.port({ op: 'list', args: [path] })
	}
	snapshot(path: string): Promise<SnapshotEntry[]> {
		return this.port({ op: 'snapshot', args: [path] })
	}
	read(path: string): Promise<{ text: string; modified: number }> {
		return this.port({ op: 'read', args: [path] })
	}
	readMany(paths: string[]): Promise<Map<string, { text: string; modified: number }>> {
		return this.port({ op: 'readMany', args: [paths] })
	}
	write(path: string, text: string): Promise<{ modified: number }> {
		return this.port({ op: 'write', args: [path, text] })
	}
	async writeBytes(path: string, data: Blob): Promise<{ modified: number }> {
		return this.port({ op: 'writeBytes', args: [path, new Uint8Array(await data.arrayBuffer())] })
	}
	async readBytes(path: string): Promise<Blob> {
		const { data, modified } = await this.port<{ data: Uint8Array<ArrayBuffer>; modified: number }>({ op: 'readBytes', args: [path] })
		return new File([data], path.slice(path.lastIndexOf('/') + 1), { lastModified: modified })
	}
	mkdir(path: string): Promise<void> {
		return this.port({ op: 'mkdir', args: [path] })
	}
	rename(from: string, to: string): Promise<void> {
		return this.port({ op: 'rename', args: [from, to] })
	}
	remove(path: string, opts?: { recursive?: boolean }): Promise<void> {
		return this.port({ op: 'remove', args: [path, opts] })
	}
	stat(path: string): Promise<FileInfo | null> {
		return this.port({ op: 'stat', args: [path] })
	}
}
