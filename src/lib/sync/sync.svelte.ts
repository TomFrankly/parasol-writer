/**
 * Sync as the app sees it: whether this copy of Writer can sync, the open workspace's state, and
 * turning it on and off (Settings › Account). The work is the engine's (engine.ts), in the vault's
 * main tab; the other tabs show what it says and ask it for things over a channel.
 *
 * Nothing is sent anywhere until a workspace's sync is turned on: with it off, not even a request
 * to see whether there is something to sync with.
 */
import { untrack } from 'svelte'
import type { Vault } from '../fs/sqlite-vault'
import { holdSaves } from '../blocks/db-store'
import { isNativeApp } from '../native'
import { vaultFile } from '../workspace/roots'
import { workspaces, type WorkspaceInfo } from '../workspace/workspaces.svelte'
import { SyncEngine, type EngineParts, type SyncStatus } from './engine'
import { SYNC_VERSION, type AccountWorkspace } from './protocol'
import { Api, SyncProblem, browserTransport } from './transport'
import type { SyncState } from './vault-sync'

const OFF: SyncStatus = { state: 'off', message: null, waiting: 0, at: null, skipped: [] }
/** The app is back in front: what's new is asked for, unless it just was. */
const RECENT = 10_000

type Note = { t: 'ask' } | { t: 'status'; status: SyncStatus } | { t: 'now' } | { t: 'restart' } | { t: 'name'; name: string }

/** The page came from a private copy, which says so in a cookie (server/worker.ts). */
export const onPrivateCopy = (): boolean => typeof document !== 'undefined' && /(^|; )private-copy=1(;|$)/.test(document.cookie)
/** Whether there can be an account to sync with: a private copy in a browser, or the phone app. */
export const canSync = (): boolean => isNativeApp() || onPrivateCopy()

type Open = { vault: Vault; file: string; flush: () => Promise<void>; took: (keys: string[]) => Promise<void> }

class Sync {
	status = $state.raw<SyncStatus>(OFF)
	/** The open workspace syncs. */
	get on() {
		return this.status.state !== 'off'
	}
	private open: Open | null = null
	private engine: SyncEngine | null = null
	private channel: BroadcastChannel | null = null
	private api: Promise<Api> | null = null

	/** The private copy, reached the way this app reaches it. */
	reach(): Promise<Api> {
		return (this.api ??= isNativeApp() ? import('../phone/transport').then((m) => new Api(m.phoneTransport)) : Promise.resolve(new Api(browserTransport)))
	}

	/** The workspace is open: it syncs from here on, if its sync is on. */
	async start(open: Open): Promise<void> {
		if (!canSync() || this.open) return
		this.open = open
		this.channel = new BroadcastChannel(`parasol-sync:${open.file}`)
		this.channel.onmessage = (e: MessageEvent<Note>) => {
			const m = e.data
			if (!open.vault.main) {
				if (m.t === 'status') this.status = m.status
			} else if (m.t === 'ask') this.post({ t: 'status', status: this.status })
			else if (m.t === 'now') void this.engine?.now()
			else if (m.t === 'restart') void this.boot()
			else if (m.t === 'name') workspaces.rename(workspaces.current, m.name)
		}
		open.vault.onwrite = () => this.engine?.wrote()
		open.vault.onmain = () => void this.boot()
		const back = (): void => {
			// Put away: what was just typed goes up now, not in a moment.
			if (document.visibilityState === 'hidden') {
				if (this.on && open.vault.main) void open.flush().then(() => this.engine?.send()).catch(() => {})
				return
			}
			if (this.on && Date.now() - (this.status.at ?? 0) > RECENT) void this.now()
		}
		window.addEventListener('online', back)
		document.addEventListener('visibilitychange', back)
		// Renamed here: the account's list says so too.
		$effect.root(() => {
			$effect(() => {
				const { name, sync } = workspaces.info
				if (!sync || name === sync.name || !this.on) return
				const later = setTimeout(() => untrack(() => (open.vault.main ? void this.engine?.renamed() : this.post({ t: 'name', name }))), 1000)
				return () => clearTimeout(later)
			})
		})
		if (open.vault.main) await this.boot()
		else this.post({ t: 'ask' })
	}
	private post(m: Note) {
		this.channel?.postMessage(m)
	}
	private parts(api: Api, open: Open): EngineParts {
		return {
			api,
			call: open.vault.call,
			flush: () => open.flush().catch(() => {}),
			hold: holdSaves,
			took: async (keys) => {
				open.vault.tell(keys)
				await open.took(keys)
			},
			changed: (s) => {
				this.status = s
				this.post({ t: 'status', status: s })
			},
			name: {
				here: () => workspaces.info.name,
				synced: () => workspaces.info.sync?.name,
				rename: (name) => {
					if (workspaces.info.name !== name) workspaces.rename(workspaces.current, name)
					workspaces.setSync(workspaces.current, { id: workspaces.info.sync!.id, name })
				},
				shape: 'notes',
			},
			// A phone gets a recording when it's opened; a computer keeps them all, for its backups.
			files: !isNativeApp(),
		}
	}
	/** Starts the engine over: sync was turned on or off, or this tab has the vault now. */
	private async boot() {
		const { open } = this
		if (!open) return
		this.engine?.stop()
		this.engine = null
		const s = await open.vault.call<SyncState | null>('sync.state')
		if (!s) {
			this.status = OFF
			this.post({ t: 'status', status: OFF })
			return
		}
		// Kept with the workspace, so Account can tell which of the account's workspaces are here.
		if (workspaces.info.sync?.id !== s.id) workspaces.setSync(workspaces.current, { id: s.id })
		const engine = new SyncEngine(this.parts(await this.reach(), open))
		if (this.engine) return
		this.engine = engine
		await engine.start()
	}
	private async restart() {
		if (this.open?.vault.main) await this.boot()
		else this.post({ t: 'restart' })
	}
	/** Sync Now. */
	async now(): Promise<void> {
		if (this.open?.vault.main) await this.engine?.now()
		else this.post({ t: 'now' })
	}

	/** Turns sync on for the open workspace: it's put on the account, and everything in it goes up. */
	async turnOn(): Promise<void> {
		const { open } = this
		if (!open) throw new Error('The workspace isn’t open.')
		const api = await this.reach()
		await open.flush()
		const id = await open.vault.call<string>('sync.name')
		const { name } = workspaces.info
		await api.put(id, { name, shape: 'notes', version: SYNC_VERSION })
		await open.vault.call('sync.turnOn', id)
		workspaces.setSync(workspaces.current, { id, name })
		// Not waited for: the first upload can take a while, and says how it goes.
		void this.restart()
	}
	/** Turns sync off: the workspace stays here and on the account, each as it is. */
	async turnOff(): Promise<void> {
		if (!this.open) return
		this.engine?.stop()
		this.engine = null
		await this.open.vault.call('sync.turnOff')
		workspaces.setSync(workspaces.current, null)
		await this.restart()
	}
	/** Deletes a workspace from the account. The copies on devices stay, and stop syncing. */
	async remove(id: string): Promise<void> {
		await (await this.reach()).delete(id)
		if (workspaces.info.sync?.id === id) await this.turnOff()
		else for (const w of workspaces.list) if (w.sync?.id === id) workspaces.setSync(w.id, null)
	}

	/** Where each workspace being downloaded is kept, once its vault is open. */
	private coming = new Map<string, Vault>()
	/**
	 * Downloads a workspace of the account's that isn't here: all of it, before it's on the list, so
	 * it never opens half there. Stopped in the middle, the next try goes on from where it was. `part`
	 * says how far along it is (0 to 1). Its id here.
	 */
	async download(w: AccountWorkspace, part: (done: number) => void): Promise<string> {
		const here = workspaces.list.find((x) => x.sync?.id === w.id)
		if (here) return here.id
		const local = w.id.replaceAll('-', '').slice(0, 12)
		const api = await this.reach()
		let vault = this.coming.get(w.id)
		if (!vault) {
			const { openVault } = await import('../fs/sqlite-vault')
			vault = await openVault(vaultFile(local), () => {}, 'blocks')
			this.coming.set(w.id, vault)
		}
		await vault.call('shape', 'notes')
		await vault.call('sync.turnOn', w.id, true)
		await new SyncEngine({ api, call: vault.call, flush: async () => {}, took: () => {}, changed: () => {} }).bring(part)
		// Its name as it is, though another here may have the same one: a new name would go back to the account.
		workspaces.bring({ id: local, name: w.name, kind: 'database', sync: { id: w.id, name: w.name } })
		return local
	}

	/** A file's bytes, fetched first when this device doesn't have them yet. */
	async file(id: string): Promise<void> {
		if (!this.open || !this.on) return
		const { vault } = this.open
		const hash = await vault.call<string | null>('sync.fileWanted', id)
		if (!hash) return
		try {
			await vault.call('sync.fileGot', id, await (await this.reach()).file(`workspaces/${workspaces.info.sync!.id}/media/${hash}`))
		} catch (e) {
			throw e instanceof SyncProblem && e.why === 'offline' ? new Error('This file isn’t on this device yet. It will open once you’re online.') : e
		}
	}
}

export const sync = new Sync()
/** Which of the account's workspaces a workspace here is. */
export const syncedAs = (w: WorkspaceInfo): string | undefined => w.sync?.id
