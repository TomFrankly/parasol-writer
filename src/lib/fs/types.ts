/**
 * The file system a workspace root reads and writes. Paths are relative to the root, joined with
 * "/", with no leading slash; "" is the root itself. One implementation (handle-fs.ts) serves both
 * a real folder the person picked (File System Access) and the browser's private storage (OPFS).
 */
export type EntryKind = 'file' | 'directory'

/** `modified`: a file's last-modified time, when `list` was asked for times (`{ times: true }`). */
export type Entry = { name: string; kind: EntryKind; modified?: number }

/** One entry of a `snapshot`: its whole path under the root, and what `stat` would say of it. */
export type SnapshotEntry = { path: string } & FileInfo

export type FileInfo = {
	/** Last-modified time, ms since 1970. Directories report 0. */
	modified: number
	size: number
	kind: EntryKind
}

export interface RootFS {
	/**
	 * The entries directly in a folder, unsorted. With `times`, each file also carries its modified
	 * time, read in the same pass: one call per folder instead of a stat per file (what a rescan for
	 * changes made in other apps needs). A backend may give times always; one that can't, never.
	 */
	list(path: string, opts?: { times?: boolean }): Promise<Entry[]>
	read(path: string): Promise<{ text: string; modified: number }>
	/**
	 * Writes a file whole. The browser writes to a swap file and swaps it in when the write closes,
	 * so a crash mid-save never leaves a half-written note. Parent folders are made as needed.
	 */
	write(path: string, text: string): Promise<{ modified: number }>
	/** Writes a file's bytes whole (a pasted picture), as `write`. */
	writeBytes(path: string, data: Blob): Promise<{ modified: number }>
	/** A file's bytes (a picture a note shows). */
	readBytes(path: string): Promise<Blob>
	mkdir(path: string): Promise<void>
	/** Moves or renames a file or folder. `to` must not exist. */
	rename(from: string, to: string): Promise<void>
	/**
	 * Deletes a file, or an empty folder; a folder with anything in it only with `recursive`. Never
	 * the root itself (an empty path). Only the app's own folder (.parasol) is ever removed whole.
	 */
	remove(path: string, opts?: { recursive?: boolean }): Promise<void>
	/** null when nothing is at `path`. */
	stat(path: string): Promise<FileInfo | null>
	/**
	 * Optional, for a backend where each call is a round trip (a server, a database): every file and
	 * folder under `path` ("" for the whole root), at any depth, in one call, in any order. Hidden
	 * folders (".parasol") may be left out. With it, a rescan is one call however many folders there
	 * are, and changed notes are found from these times without a stat each. Leave it out when a
	 * walk of `list` costs the same (a disk).
	 */
	snapshot?(path: string): Promise<SnapshotEntry[]>
	/**
	 * Optional, as `snapshot`: many notes' text in one call. A path that can't be read is left out of
	 * the map rather than failing the rest.
	 */
	readMany?(paths: string[]): Promise<Map<string, { text: string; modified: number }>>
	/** The path of a file handle inside this root (a note opened from Finder), or null when it's elsewhere. */
	resolve?(file: FileSystemFileHandle): Promise<string | null>
}

export const join = (...parts: string[]) => parts.filter(Boolean).join('/')
export const parentOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1)
/** "Notes/Trip.md" → "Trip"; a folder's own name is kept whole. */
export const stem = (name: string) => name.replace(/\.(md|markdown)$/i, '')
export const isNote = (name: string) => /\.(md|markdown)$/i.test(name)
