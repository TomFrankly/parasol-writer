/** What the block's parts share: the connection to Notion, made as the page loads, and this browser's cache. */
import { Cache } from './cache'
import type { Connection } from './notion-vault'

let connected!: (c: Connection) => void
let failed!: (e: Error) => void
export const connection = new Promise<Connection>((ok, fail) => ((connected = ok), (failed = fail)))
connection.catch(() => {})
export const connect = (c: Connection): void => connected(c)
export const notConnected = (e: Error): void => failed(e)

/** Outside Notion the stand-ins answer, and keep nothing between visits. */
export const outside = window.parent === window
export const cache = new Cache(outside ? `writer-notion-fake-${Date.now()}` : 'writer-notion')
