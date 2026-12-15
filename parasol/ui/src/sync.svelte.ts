/**
 * Whether the app's changes have reached where they're kept (`@parasolui/ui/sync`), for the
 * SyncStatus pill (Saving…, Saved, Offline · 3 queued, Couldn't save · Retry) and for marks on the
 * values still saving or that failed. Built on `connection`: a save made
 * while offline waits in a queue and goes when the browser is back online.
 *
 *   const sync = new SyncTracker({ toaster })
 *   sync.run({ label: 'Priority', keys: ['t12:priority'], save: () => api.patch(…), revert: () => … })
 *
 *   <PageHeader title="Tasks">{#snippet actions()}<SyncStatus {sync} />{/snippet}</PageHeader>
 *
 * - The change is already on screen (local first); `save` sends it. While it runs, its `keys` are
 *   `pending`; once it saves they're `saved` for a moment (a tick on the value), then unmarked;
 *   when it fails they're `failed`, the pill says "Couldn't save · Retry" and the toaster (when
 *   given) says what didn't save, with Retry and Revert (`revert` puts the old value back).
 *   A failed change keeps its value until one of those.
 * - Offline (`connection.online` false, or `online` here): `run` queues the save; so does a save
 *   that fails while offline. The queue goes, oldest first, when the browser is back online.
 * - `editing`: set it while the person types, before anything is sent ("Editing").
 * - `group`: jobs that each send whatever is waiting when they run (one document's
 *   changes) share a group. They go one at a time, oldest first, however they're started (`run`,
 *   Retry, back online), so two never race with the same base; and one that saves settles the
 *   group's older ones that failed or wait, so a blip that a later save covered stops saying
 *   "Couldn't save".
 * - A data view marks its cells with `syncWrites` (@parasolui/views), which runs a save per change.
 */
import { connection } from './connection.svelte'
import type { Toaster } from './components/toast/toast-store.svelte'

/** What the pill shows. `idle`: nothing saved yet this visit, so it shows nothing. */
export type SyncState = 'idle' | 'editing' | 'saving' | 'saved' | 'offline' | 'failed'

/** A mark on one value: still saving (or queued), failed to save, or saved a moment ago (a tick). */
export type SyncMark = 'pending' | 'failed' | 'saved'

/** How long a value keeps its saved tick after its save went through (ms). */
export const SAVED_MARK_MS = 1500

export type SyncJob = {
	/** What it saves, in a few words ("Priority", "3 values"), for the failure toast. */
	label?: string
	/** The values it saves (any keys the app likes; syncWrites uses row and field), for their marks. */
	keys?: string[]
	/** Sends the change. Throwing (or rejecting) means it didn't save. */
	save: () => unknown
	/** Puts the old value back, for Revert after a failure. Without it, only Retry is offered. */
	revert?: () => void
	/**
	 * Jobs that send the same thing, whatever is waiting when each runs (a document's changes): they
	 * go one at a time, oldest first, and one that saves settles the group's older failed and waiting
	 * ones. Without it a job is on its own, as before.
	 */
	group?: string
}

export type SyncOptions = {
	/** Where a failure says what didn't save, with Retry and Revert. Without it, the pill alone says it. */
	toaster?: Toaster
	/** Whether to send now. Defaults to `connection.online`; a demo or a test passes its own. */
	online?: () => boolean
	/** The clock, for `savedAt`. */
	now?: () => number
}

type Entry = { id: number; job: SyncJob; state: 'queued' | 'saving' | 'failed'; error?: unknown }

/** The failure toast's id: one toast for every failure, updated in place. */
export const SYNC_TOAST = 'parasol-sync-failed'

let nextId = 0

export class SyncTracker {
	/** Set while the person is typing, before a save starts: "Editing". */
	editing = $state(false)
	/** When the last save finished (ms), or null before the first. */
	savedAt = $state<number | null>(null)

	#entries = $state<Entry[]>([])
	/** Values saved a moment ago, for their tick: key → the save that did it. */
	#saved = $state<Map<string, number>>(new Map())
	#online: () => boolean
	#toaster: Toaster | undefined
	#now: () => number
	#stop: () => void
	/** Per group, the end of its line: the next of its jobs waits for this. */
	#lines = new Map<string, Promise<void>>()
	/** Jobs a later save of their group settled while they waited their turn. */
	#settled = new Set<number>()

	constructor(options: SyncOptions = {}) {
		this.#online = options.online ?? (() => connection.online)
		this.#toaster = options.toaster
		this.#now = options.now ?? Date.now
		// Back online: send what waited.
		this.#stop = $effect.root(() => {
			$effect(() => {
				if (this.#online()) this.flush()
			})
		})
	}

	get online() {
		return this.#online()
	}
	/** Saves under way. */
	get saving() {
		return this.#entries.filter((e) => e.state === 'saving').length
	}
	/** Saves waiting to go online. */
	get queued() {
		return this.#entries.filter((e) => e.state === 'queued').length
	}
	/** Saves that failed, until Retry or Revert. */
	get failed() {
		return this.#entries.filter((e) => e.state === 'failed').length
	}
	/** The newest failure's error, or null. */
	get error(): unknown {
		return this.#entries.findLast((e) => e.state === 'failed')?.error ?? null
	}

	get state(): SyncState {
		if (this.failed) return 'failed'
		if (!this.online) return 'offline'
		if (this.saving || this.queued) return 'saving'
		if (this.editing) return 'editing'
		return this.savedAt === null ? 'idle' : 'saved'
	}

	/** The mark on a value: its newest save's; `saved` for a moment once that went through, then none. */
	mark(key: string): SyncMark | undefined {
		const e = this.#entries.findLast((e) => e.job.keys?.includes(key))
		if (!e) return this.#saved.has(key) ? 'saved' : undefined
		return e.state === 'failed' ? 'failed' : 'pending'
	}

	/** Sends a change (or queues it while offline). Resolves true once it's saved, false if it failed or waits. */
	run(job: SyncJob): Promise<boolean> {
		const entry: Entry = { id: nextId++, job, state: 'queued' }
		this.#entries = [...this.#entries, entry]
		this.editing = false
		return this.online ? this.#send(entry.id) : Promise.resolve(false)
	}

	/** Sends every failed and queued save again (while online). */
	retry() {
		if (!this.online) return
		for (const e of this.#entries) if (e.state !== 'saving') void this.#send(e.id)
	}

	/** Puts back the old values of every failed save that can, and forgets those saves. */
	revert() {
		const failed = this.#entries.filter((e) => e.state === 'failed')
		const gone = new Set(failed.filter((e) => e.job.revert).map((e) => e.id))
		this.#entries = this.#entries.filter((e) => !gone.has(e.id))
		for (const e of failed) e.job.revert?.()
		this.#toast()
	}

	/** Sends what's queued, oldest first. Runs on its own when the browser comes back online. */
	flush() {
		for (const e of this.#entries) if (e.state === 'queued') void this.#send(e.id)
	}

	/** Stops watching the connection. */
	destroy() {
		this.#stop()
	}

	/** Gives the values a save just sent a tick for SAVED_MARK_MS. A later save of the same value owns its tick. */
	#tick(id: number, keys: string[] | undefined) {
		if (!keys?.length) return
		const next = new Map(this.#saved)
		for (const k of keys) next.set(k, id)
		this.#saved = next
		setTimeout(() => {
			const left = new Map(this.#saved)
			for (const k of keys) if (left.get(k) === id) left.delete(k)
			if (left.size !== this.#saved.size) this.#saved = left
		}, SAVED_MARK_MS)
	}

	#set(id: number, patch: Partial<Entry>) {
		this.#entries = this.#entries.map((e) => (e.id === id ? { ...e, ...patch } : e))
	}

	async #send(id: number): Promise<boolean> {
		const entry = this.#entries.find((e) => e.id === id)
		if (!entry || entry.state === 'saving') return false
		this.#set(id, { state: 'saving', error: undefined })
		const group = entry.job.group
		if (group === undefined) return this.#attempt(id)
		// One at a time in a group: wait for the one before (none waiting: it goes at once, as a lone job does).
		const before = this.#lines.get(group)
		let done!: () => void
		const mine = new Promise<void>((r) => (done = r))
		const line = before ? before.then(() => mine) : mine
		this.#lines.set(group, line)
		try {
			if (before) await before
			return await this.#attempt(id)
		} finally {
			done()
			if (this.#lines.get(group) === line) this.#lines.delete(group)
		}
	}

	async #attempt(id: number): Promise<boolean> {
		const entry = this.#entries.find((e) => e.id === id)
		// Gone while it waited: a later save of its group settled it, or it was reverted.
		if (!entry) return this.#settled.delete(id)
		try {
			await entry.job.save()
		} catch (error) {
			if (!this.#entries.some((e) => e.id === id)) return false
			// Offline: it waits for the connection rather than failing.
			this.#set(id, this.online ? { state: 'failed', error } : { state: 'queued' })
			this.#toast()
			return false
		}
		// What it sent covers its group's older jobs (each sends whatever is waiting): they're saved too.
		const group = entry.job.group
		const covered = group === undefined ? [] : this.#entries.filter((e) => e.id < id && e.job.group === group)
		for (const e of covered) this.#settled.add(e.id)
		this.#entries = this.#entries.filter((e) => e.id !== id && !covered.includes(e))
		this.savedAt = this.#now()
		this.#tick(id, [...new Set([...(entry.job.keys ?? []), ...covered.flatMap((e) => e.job.keys ?? [])])])
		this.#toast()
		return true
	}

	/** The one failure toast: what didn't save, with Retry and Revert; gone when nothing has failed. */
	#toast() {
		const t = this.#toaster
		if (!t) return
		const failed = this.#entries.filter((e) => e.state === 'failed')
		if (!failed.length) {
			t.dismiss(SYNC_TOAST)
			return
		}
		const labels = [...new Set(failed.map((e) => e.job.label).filter(Boolean))]
		const what = failed.length === 1 && labels.length === 1 ? labels[0] : `${failed.length} changes`
		t.show({
			id: SYNC_TOAST,
			status: 'error',
			title: `Couldn’t save ${what}`,
			description: errorText(this.error) || 'Your change is still here. Try again, or put the old value back.',
			duration: Infinity,
			action: { label: 'Retry', onClick: () => this.retry() },
			actions: failed.some((e) => e.job.revert) ? [{ label: 'Revert', onClick: () => this.revert() }] : undefined,
		})
	}
}

/** An error as one line of text ("" for none). */
export function errorText(error: unknown): string {
	if (error == null) return ''
	if (error instanceof Error) return error.message
	if (typeof error === 'string') return error
	try {
		return JSON.stringify(error)
	} catch {
		return String(error)
	}
}
