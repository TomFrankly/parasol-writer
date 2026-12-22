/** Sync's own tables and settings in a workspace's database. They're about this copy of it: a backup leaves them out, and one put back is a workspace of its own. */
import type { Database } from '@sqlite.org/sqlite-wasm'

export const isSyncTable = (name: string) => name.startsWith('sync_')

/** Takes sync out of a database. */
export function forgetSync(db: Database) {
	for (const name of (db.selectValues("SELECT name FROM main.sqlite_master WHERE type = 'table'") as string[]).filter(isSyncTable)) db.exec(`DROP TABLE main."${name}"`)
	db.exec("DELETE FROM meta WHERE key IN ('sync-id', 'sync-device', 'sync-seq', 'sync-was')")
}
