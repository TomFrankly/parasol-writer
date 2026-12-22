/**
 * What a device and the server say to each other (docs/sync-plan.md). Types and limits only, so both
 * the app and the Worker (server/) use this file.
 *
 * A workspace is a set of items, each with a key (`rec:<folder>/<note>`, `text:…`, `page:…`) and a
 * value (JSON as text; null for one deleted). The server numbers every change, in the order they
 * arrive. A device says which number of an item it changed (`base`): if the server has a later one,
 * the change is refused and the later one comes back, for the device to put the two together.
 */

/** The version of the items' format. A device older than a workspace's doesn't sync it: it would drop what it can't read. */
export const SYNC_VERSION = 1

/** A change going up: `base` is the number of the item it was made from (0: the device never had one). `media` is the hashes of the files its value names. */
export type Change = { key: string; base: number; value: string | null; media?: string[] }
/** An item as the server has it. `mine`: this device's own, so its value is left out. */
export type Item = { key: string; seq: number; value: string | null; media?: string[]; mine?: true }
export type Pushed = { done: { key: string; seq: number }[]; refused: Item[]; seq: number }
export type Pulled = { items: Item[]; seq: number; more: boolean }
/** A workspace on the account. */
export type AccountWorkspace = { id: string; name: string; shape: string; version: number; created: number }
/** One workspace's own numbers. `object` is its Durable Object's id, to find it in Cloudflare's dashboard. */
export type WorkspaceInfo = AccountWorkspace & { seq: number; size: number; media: number; mediaSize: number; object: string }

/** A push and a pull stop at about this many characters (one bigger item goes alone). */
export const BATCH = 1_500_000
/** A push and a pull have at most this many items. */
export const BATCH_ITEMS = 500
/** The largest value one item can have, in characters: a text of millions of words. */
export const MOST_VALUE = 16_000_000
/** The largest file that can be sent (Cloudflare's limit for one request is 100 MB). */
export const MOST_FILE = 95_000_000

export const WORKSPACE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const HASH = /^[0-9a-f]{64}$/
export const KEY = /^[a-z]{1,12}:[^\0]{1,500}$/
