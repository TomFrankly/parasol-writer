/**
 * A page drawn in steps as it opens, so its pane's opening ease runs at full frame rate (a side peek
 * opened at a low frame rate). The page's shell (bar, cover, title) and
 * as much of its list as costs about a screenful are drawn at once; the rest of the list follows a
 * frame at a time once the pane's width has eased, each step only as much as fits a frame, and
 * then the page's text. A short page is drawn whole, text and all, in its first frame. At rest
 * everything is drawn, as before: only the order in time changes.
 *
 * Each item has a weight (a property's: 1 plus the refs it shows). The cost of a weight is learnt as
 * it goes (each step is timed), so a slow machine or 4x throttling takes smaller steps.
 *
 *   const staged = new Staged(() => id, () => weights, { first: 60, wait: () => paneEasing.on })
 *   {#each list.slice(0, staged.count) as …}   {#if staged.done}<Editor … />{/if}
 */
import { flushSync } from 'svelte'

export type StagedOptions = {
	/** A list this heavy or lighter is drawn whole at once with the shell, as without steps. */
	first?: number
	/** Of a heavier list, the weight drawn at once with the shell (the top of the first screen). */
	lead?: number
	/** Hold the steps: a pane's width is easing. */
	wait?: () => boolean
	/** A step's budget (ms). */
	budget?: number
}

/** What a weight costs (ms): a guess until a step has been timed, then learnt (and kept for the next page). */
let rate = 0.3

export class Staged {
	#key: () => unknown
	#weights: () => number[]
	#o: Required<StagedOptions>
	/** The key the steps so far were for, how many items are drawn, and whether the text is. */
	#at = $state<{ key: unknown; count: number; text: boolean }>({ key: undefined, count: 0, text: false })

	constructor(key: () => unknown, weights: () => number[], options: StagedOptions = {}) {
		this.#key = key
		this.#weights = weights
		this.#o = { first: 60, lead: 10, wait: () => false, budget: 16, ...options }
		$effect(() => {
			const k = this.#key()
			return this.#run(k)
		})
	}

	/** How many items are drawn at once with the shell: all of a short list (within `first`), else those within `lead`. */
	#firstCount(weights: number[]): number {
		let all = 0
		for (const w of weights) if ((all += w) > this.#o.first) break
		if (all <= this.#o.first) return weights.length
		let sum = 0
		let n = 0
		for (const w of weights) {
			if (sum + w > this.#o.lead) break
			sum += w
			n++
		}
		return n
	}

	/** Items drawn now. */
	get count(): number {
		const at = this.#at
		const weights = this.#weights()
		if (at.key === this.#key()) return Math.min(at.count, weights.length)
		const n = this.#firstCount(weights)
		return n
	}
	/** The whole list is drawn, and the text may be. */
	get done(): boolean {
		const at = this.#at
		if (at.key === this.#key()) return at.text
		return this.#textAtOnce()
	}

	/** Everything now, text and all (a key that goes into the text needs it there): drawn before this returns. */
	finish(): void {
		if (this.done) return
		this.#at = { key: this.#key(), count: Infinity, text: true }
		flushSync()
	}

	/** A short page is drawn whole at once, text and all. */
	#textAtOnce(): boolean {
		const weights = this.#weights()
		return this.#firstCount(weights) >= weights.length
	}

	#run(key: unknown): () => void {
		let live = true
		let frame = 0
		const ch = typeof MessageChannel === 'undefined' ? null : new MessageChannel()
		const next = () => {
			if (!live) return
			// After the frame is drawn: a step's work goes before the next one, never into this one.
			frame = requestAnimationFrame(() => (ch ? ch.port2.postMessage(0) : setTimeout(step)))
		}
		if (ch) ch.port1.onmessage = () => step()
		const step = () => {
			if (!live) return
			const weights = this.#weights()
			const at = this.#at.key === key ? this.#at : { key, count: this.#firstCount(weights), text: this.#textAtOnce() }
			let count = Math.min(at.count, weights.length)
			if (count >= weights.length) {
				// All drawn: so are any items added later (Infinity), and the text once nothing waits.
				if (at.text) return void (at.count !== Infinity && (this.#at = { key, count: Infinity, text: true }))
				this.#at = { key, count: Infinity, text: true }
				return
			}
			// No step while a pane's width eases: its frames are the ease's alone.
			if (this.#o.wait()) return next()
			const budget = this.#o.budget
			// As many as fit the budget at the cost learnt so far; one alone when it's over.
			let sum = 0
			let n = count
			while (n < weights.length && (n === count || (sum + weights[n]) * rate <= budget)) {
				sum += weights[n]
				n++
			}
			const t0 = performance.now()
			this.#at = { key, count: n, text: false }
			flushSync()
			const took = performance.now() - t0
			// What a weight costs, learnt from each step (a step under 1ms says little).
			if (took > 1 && sum > 0) rate = rate * 0.3 + (took / sum) * 0.7
			next()
		}
		next()
		return () => {
			live = false
			cancelAnimationFrame(frame)
			if (ch) ch.port1.onmessage = null
		}
	}
}
