/** In place of src/lib/fs/sqlite-vault.ts: the workspace's vault is Notion. */
import type { SqliteFS } from '../../../../src/lib/fs/sqlite-fs'
import type { Vault } from '../../../../src/lib/fs/sqlite-vault'
import { toaster } from '../../../../src/toaster'
import { cache, connection } from '../connection'
import { layout } from '../layout'
import { noteSettings } from '../note-screen'
import { NoteSettings } from '../note-settings'
import { NotionVault } from '../notion-vault'

export type { Vault }
/** The open vault, for the workspace menu. */
export const open: { vault: NotionVault | null } = { vault: null }

const no = async (): Promise<never> => {
	throw new Error('A workspace in Notion has no files or backups of its own.')
}

export async function openVault(_file: string, _onchange: () => void, _kind?: string, onsync: (keys: string[]) => void = () => {}): Promise<Vault> {
	const [{ blockTree }, { DbSource }] = await Promise.all([import('../../../../src/lib/blocks/block-tree.svelte'), import('../../../../src/lib/blocks/db-source.svelte')])
	// A note's properties are the ones the Notion database has: the kit leaves out what a source can't do.
	for (const op of ['addField', 'duplicateField', 'removeField', 'setType']) Object.defineProperty(DbSource.prototype, op, { value: undefined, configurable: true })
	// Writer takes news once it's ready: what comes before that waits.
	let waiting: string[] = []
	const send = (keys: string[]): void => {
		waiting.push(...keys)
		if (blockTree.status !== 'ready') return void (waiting.length === keys.length && setTimeout(wait, 50))
		const now = [...new Set(waiting)]
		waiting = []
		onsync(now)
	}
	const wait = (): void => (blockTree.status === 'loading' ? void setTimeout(wait, 50) : send([]))
	const settings = new NoteSettings(localStorage, noteSettings, async (page, json) => (await connection).rows.setSettings(page, json), (message) => toaster.error(message))
	settings.follow()
	const vault = new NotionVault(connection, cache, localStorage, send, (message) => toaster.info(message), settings, layout)
	await vault.open()
	open.vault = vault
	return {
		fs: null as unknown as SqliteFS,
		call: (op, ...args) => vault.call(op, ...args),
		id: 'notion',
		exportDb: no,
		snapshot: no,
		main: true,
		writes: 0,
		onwrite: null,
		onmain: null,
		tell: () => {},
	}
}
export const restoreVault = no
export const deleteVault = no
