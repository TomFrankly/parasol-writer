/**
 * `@parasolui/views/embed`: database view blocks for the page editor (fb-tabs). Its own entry, so the views barrel never loads the editor: `databaseBlocks(host)` is the editor
 * extension an app adds to its pages' editors (with `@parasolui/editor`'s `database` node, in the page
 * preset), drawing each block with DatabaseBlock over the app's databases (`host`).
 */
import { databaseViews, type Extension } from '@parasolui/editor'
import DatabaseBlock from './embed/DatabaseBlock.svelte'
import type { DatabaseBlockHost } from './embed/host'
import { readViewClip } from './view-clipboard'

export { BlockViews, type BlockTabsDb, type BlockTabsOf } from './embed/block-views.svelte'
export { blockHeight, BLOCK_MAX } from './embed/layout'
export type { DatabaseBlockHost, DatabaseBlockMenu, DatabaseBlockRef, DatabaseHandle, DatabaseInfo } from './embed/host'
export { DatabaseBlock }

/**
 * The editor extension that draws database view blocks over the app's databases, with the `/`
 * menu's database rows. With `host.pasteView`, a pasted view (Copy link to view) becomes a linked
 * view block.
 */
export function databaseBlocks(host: DatabaseBlockHost, options?: { slash?: boolean }): Extension {
	const paste = host.pasteView
		? (data: DataTransfer) => {
				const clip = readViewClip(data)
				return clip ? (host.pasteView?.(clip) ?? null) : null
			}
		: undefined
	return databaseViews(DatabaseBlock, { host }, { ...options, paste })
}
