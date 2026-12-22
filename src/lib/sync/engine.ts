/**
 * Sync's work for one open workspace: it asks the private copy what's new, puts it in the vault,
 * and sends what changed here (docs/sync-plan.md). The vault's worker knows what changed and how to
 * put two versions together (vault-sync.ts); this decides when, and carries it across.
 *
 * One tab does it: the vault's main tab. Changes go up about 2 seconds after the last one, and at
 * least every 8 while someone types. A live connection says when another device has changed
 * something; it's asked for then, and whenever the app comes back or the connection does.
 */
import type { Item, Pulled, Pushed } from './protocol'
import { SYNC_VERSION } from './protocol'
import { SyncProblem, type Api, type Trouble } from './transport'
import type { Skipped, SyncState, Taken } from './vault-sync'

type Call = <T>(op: string, ...args: unknown[]) => Promise<T>
export type SyncStatus = {
	/** `on`: everything is in the private copy, or on its way. */
	state: 'off' | 'syncing' | 'on' | 'older' | Trouble
	/** What went wrong, in a sentence. */
	message: string | null
	/** Changes the private copy doesn't have yet. */
	waiting: number
	/** When everything here was last in the private copy, and the other way round (ms). */
	at: number | null
	/** What can't be synced, each with why. */
	skipped: Skipped[]
}
export type EngineParts = {
	api: Api
	call: Call
	/** Saves what's typed and not in the vault yet, so what comes in is put together with it. */
	flush: () => Promise<void>
	/** Runs this with nothing saved to the vault meanwhile: what comes in and what's open are joined first. */
	hold?: <T>(go: () => Promise<T>) => Promise<T>
	/** These items changed in the vault: what's open shows them, in every tab. */
	took: (keys: string[]) => Promise<void> | void
	changed: (s: SyncStatus) => void
	/** The workspace's name here, and as the account last had it; `rename` takes the account's. */
	name?: { here: () => string; synced: () => string | undefined; rename: (name: string) => void; shape: string }
	/** Get every file's bytes too, not only when it's opened. */
	files?: boolean
}

/** How long after a change it goes up, and the longest it waits while more keep coming. */
const PAUSE = 2_000
const MOST_PAUSE = 8_000
/** After a failure: how long until the next try, a little longer each time. */
const AGAIN = [2, 5, 15, 30, 60, 120].map((s) => s * 1000)
/** A day's limit is reached: it's looked at again this often. */
const LIMIT_AGAIN = 15 * 60_000
/** The live connection is asked whether it's there this often, and has this long to say so. */
const PING = 45_000
const PONG = 10_000
const NEWER = 'This workspace was changed by a newer version of Parasol Writer. Update this one to sync it.'

export class SyncEngine {
	status: SyncStatus = { state: 'off', message: null, waiting: 0, at: null, skipped: [] }
	private id = ''
	private device = ''
	private stopped = false
	private running: Promise<void> | null = null
	/** What the next run does first: ask for what's new. */
	private pullDue = true
	private more = false
	private looked = false
	private timer: ReturnType<typeof setTimeout> | undefined
	private firstWait = 0
	private failures = 0
	private line: { send(text: string): void; close(): void } | null = null
	private lineTimer: ReturnType<typeof setTimeout> | undefined
	private lineFailures = 0
	/** The number of the last change this device has asked for. */
	private seq = 0

	constructor(private parts: EngineParts) {}

	/** Starts, when the workspace syncs. */
	async start(): Promise<void> {
		const s = await this.parts.call<SyncState | null>('sync.state')
		if (this.stopped) return
		if (!s) return this.say({ state: 'off', message: null, waiting: 0 })
		this.id = s.id
		this.device = s.device
		this.seq = s.seq
		this.say({ waiting: s.waiting })
		this.connect()
		await this.now()
	}
	stop(): void {
		this.stopped = true
		clearTimeout(this.timer)
		this.hangUp()
	}
	/** Asks for what's new and sends what's here, now (Sync Now; the app came back). */
	now(): Promise<void> {
		this.pullDue = true
		if (!this.line) this.connect()
		return this.run()
	}
	/** Sends what's here now, without asking for what's new. */
	send(): Promise<void> {
		return this.failures ? Promise.resolve() : this.run()
	}
	/** Something was saved here: it goes up in a moment. */
	wrote(): void {
		if (this.stopped || !this.id) return
		// In trouble: the next try, already set, sends it.
		if (this.failures) return
		const now = Date.now()
		this.firstWait ||= now
		this.later(Math.max(0, Math.min(PAUSE, this.firstWait + MOST_PAUSE - now)))
	}
	private later(ms: number) {
		clearTimeout(this.timer)
		if (!this.stopped) this.timer = setTimeout(() => void this.run(), ms)
	}
	private say(s: Partial<SyncStatus>) {
		this.status = { ...this.status, ...s }
		this.parts.changed(this.status)
	}

	/** One run at a time; asked for during one, it goes round once more. */
	private run(): Promise<void> {
		if (this.stopped || !this.id) return Promise.resolve()
		clearTimeout(this.timer)
		this.firstWait = 0
		if (this.running) {
			this.more = true
			return this.running
		}
		this.running = (async () => {
			try {
				do {
					this.more = false
					await this.round()
				} while (this.more && !this.stopped)
				this.failures = 0
			} catch (e) {
				this.failed(e)
			} finally {
				this.running = null
			}
		})()
		return this.running
	}
	private failed(e: unknown) {
		if (this.stopped) return
		const problem = e instanceof SyncProblem ? e : new SyncProblem('failed', 'Something went wrong while syncing. It will be tried again.')
		if (!(e instanceof SyncProblem)) console.error('Sync failed', e)
		this.pullDue = true
		this.failures++
		this.say({ state: problem.why, message: problem.message })
		if (problem.why === 'gone' || problem.why === 'signin') return this.hangUp()
		this.later(problem.why === 'limit' ? LIMIT_AGAIN : AGAIN[Math.min(this.failures, AGAIN.length) - 1]!)
	}

	private async round() {
		if (this.status.state === 'older') return
		if (!this.looked) {
			if (!(await this.look())) return
			this.looked = true
		}
		// Said only when there's something to do, so the status doesn't flicker with each check.
		if (this.pullDue) await this.pull()
		await this.push()
		const s = await this.parts.call<SyncState | null>('sync.state')
		if (this.stopped || !s) return
		this.say({ state: 'on', message: null, waiting: s.waiting, at: Date.now() })
		if (this.parts.files) await this.getFiles()
	}
	/** The workspace as the account has it: its name, and whether this version can read it. */
	private async look(): Promise<boolean> {
		const w = await this.parts.api.workspace(this.id)
		if (w.version > SYNC_VERSION) {
			this.say({ state: 'older', message: NEWER })
			this.hangUp()
			return false
		}
		await this.names(w.name)
		return true
	}
	private async names(theirs: string) {
		const n = this.parts.name
		if (!n) return
		if (n.synced() !== undefined && n.here() !== n.synced()) {
			await this.parts.api.put(this.id, { name: n.here(), shape: n.shape, version: SYNC_VERSION })
			n.rename(n.here())
		} else n.rename(theirs)
	}
	/** The workspace was renamed here. */
	async renamed(): Promise<void> {
		this.looked = false
		await this.run()
	}

	private async pull(went?: () => void) {
		this.pullDue = false
		const { api, call } = this.parts
		let whole = false
		let any = false
		for (;;) {
			const page = await api.json<Pulled>('GET', `workspaces/${this.id}/changes?device=${this.device}&since=${this.seq}${whole ? '&whole' : ''}`)
			if (this.stopped) return
			if (page.items.some((i) => !i.mine)) {
				if (!any) this.say({ state: 'syncing', message: null })
				any = true
			}
			const seq = page.items.at(-1)?.seq ?? page.seq
			const t = await this.take(page.items, seq)
			if (t.again) {
				// This copy has gone back in time (a crash): its own changes are read too.
				whole = true
				continue
			}
			this.seq = seq
			went?.()
			if (!page.more) break
		}
		if (any) {
			const moved = await call<string[]>('sync.repair')
			if (moved.length) await this.parts.took(moved)
		}
	}
	/** Puts items in the vault, with the pictures they need. */
	private async take(items: Item[], seq?: number, answer?: Pushed): Promise<Taken> {
		const { api, call } = this.parts
		if (items.some((i) => !i.mine)) {
			await this.parts.flush()
			const need = await call<string[]>('sync.need', items)
			await each(need, 4, async (hash) => call('sync.give', hash, await api.file(`workspaces/${this.id}/media/${hash}`)))
			// Again: a picture can take a while, and someone may have typed.
			if (need.length) await this.parts.flush()
		}
		return this.parts.hold ? this.parts.hold(() => this.takeIn(items, seq, answer)) : this.takeIn(items, seq, answer)
	}
	private async takeIn(items: Item[], seq?: number, answer?: Pushed): Promise<Taken> {
		const { call } = this.parts
		const t = answer ? await call<Taken>('sync.pushed', answer) : await call<Taken>('sync.take', items, seq)
		const changed = new Set(t.changed)
		for (const queue = [...t.conflicts]; queue.length; ) {
			const c = queue.shift()!
			const { mergeText } = await import('./merge-text')
			const m = mergeText(c)
			const s = await call<Taken>('sync.settle', c, m.doc, m.lost)
			for (const k of s.changed) changed.add(k)
			if (m.lost) changed.add(`ver:${c.key}`)
			queue.push(...s.conflicts)
		}
		if (changed.size) await this.parts.took([...changed])
		return t
	}

	private async push() {
		const { api, call } = this.parts
		const skipped = new Map<string, Skipped>()
		// Someone typing the whole time: what's left goes with the next run.
		for (let round = 0; round < 200; round++) {
			if (this.stopped) return
			const { changes, skipped: left } = await call<{ changes: { key: string; media?: string[] }[]; skipped: Skipped[] }>('sync.collect')
			for (const s of left) skipped.set(s.key, s)
			if (!changes.length) break
			this.say({ state: 'syncing', message: null })
			const hashes = [...new Set(changes.flatMap((c) => c.media ?? []))]
			for (let i = 0; i < hashes.length; i += 1000) {
				const { missing } = await api.json<{ missing: string[] }>('POST', `workspaces/${this.id}/missing`, { hashes: hashes.slice(i, i + 1000) })
				await each(missing, 3, async (hash) => {
					const bytes = await call<Uint8Array | null>('sync.bytesOf', hash)
					if (bytes) await api.putFile(`workspaces/${this.id}/media/${hash}`, bytes)
				})
			}
			const answer = await api.json<Pushed>('POST', `workspaces/${this.id}/changes?device=${this.device}`, { changes })
			await this.take(answer.refused, undefined, answer)
			const s = await call<SyncState | null>('sync.state')
			if (s) this.say({ waiting: s.waiting })
		}
		this.say({ skipped: [...skipped.values()] })
	}

	/** Files whose bytes aren't here yet, one after the other. One that isn't in the private copy yet is asked for next time. */
	private async getFiles() {
		const { call } = this.parts
		for (const { id, hash } of await call<{ id: string; hash: string }[]>('sync.filesWanted')) {
			if (this.stopped || this.more) return
			try {
				await call('sync.fileGot', id, await this.parts.api.file(`workspaces/${this.id}/media/${hash}`))
			} catch (e) {
				if (!(e instanceof SyncProblem) || e.why !== 'failed') throw e
			}
		}
	}
	/** Downloads everything into a workspace that isn't open yet, once, and says how far it is (0 to 1). Throws when it can't go on. */
	async bring(part: (done: number) => void): Promise<void> {
		const s = (await this.parts.call<SyncState | null>('sync.state'))!
		;[this.id, this.device, this.seq] = [s.id, s.device, s.seq]
		const { version, seq } = await this.parts.api.workspace(this.id)
		if (version > SYNC_VERSION) throw new SyncProblem('failed', NEWER)
		await this.pull(() => part(seq ? Math.min(1, this.seq / seq) : 1))
	}

	// The live connection

	private hangUp() {
		clearTimeout(this.lineTimer)
		this.line?.close()
		this.line = null
	}
	private connect() {
		this.hangUp()
		if (this.stopped || !this.id || this.status.state === 'older') return
		const line = this.parts.api.by.live(`workspaces/${this.id}/live?device=${this.device}`, {
			message: (text) => {
				if (this.line !== line) return
				this.lineFailures = 0
				this.beat()
				if (text === 'pong') return
				const { seq } = JSON.parse(text) as { seq: number }
				if (seq > this.seq) {
					this.pullDue = true
					void this.run()
				}
			},
			close: () => this.line === line && this.redial(),
		})
		this.line = line
		this.lineTimer = setTimeout(() => this.redial(), PONG * 2)
	}
	/** Asks whether the connection is still there, a while from now. */
	private beat() {
		clearTimeout(this.lineTimer)
		this.lineTimer = setTimeout(() => {
			this.line?.send('ping')
			this.lineTimer = setTimeout(() => this.redial(), PONG)
		}, PING)
	}
	private redial() {
		this.hangUp()
		// A connection doesn't say why it closed: a request finds out (signed out, deleted), and asks for what was missed.
		this.lineTimer = setTimeout(() => {
			if (this.stopped) return
			this.connect()
			this.pullDue = true
			void this.run()
		}, AGAIN[Math.min(this.lineFailures++, AGAIN.length - 1)]!)
	}
}

/** Runs `go` for each, a few at a time. */
async function each<T>(list: T[], at: number, go: (x: T) => Promise<unknown>): Promise<void> {
	const left = [...list]
	await Promise.all(
		Array.from({ length: Math.min(at, left.length) }, async () => {
			for (let x = left.shift(); x !== undefined; x = left.shift()) await go(x)
		}),
	)
}
