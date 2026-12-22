/** A Durable Object's SQLite as the tests have it: SQLite in memory, in Node. */
import type { Database } from '@sqlite.org/sqlite-wasm'
import type { Storage } from './vault-log'

export const nodeStorage = (db: Database): Storage => ({
	sql: {
		exec(query, ...bind) {
			const rows = db.selectObjects(query, bind.length ? bind : undefined)
			return { toArray: () => rows }
		},
	},
	transactionSync: (run) => db.transaction(run),
})
