/**
 * A relation tab's view on one page (page/layout.ts): the layout's view settings for the tab, which
 * every page of the database shares, on this page (the view's `page`, what its This Page filter
 * stands for: the rows related to it). What the reader changes in it (properties shown, sorts,
 * filters, grouping, the layout) is the tab's for every page: it goes back to the layout a moment
 * after the last change (`save`), without the page and the search, which stay this page's. Without
 * `save` (a reader who can't change the layout) the changes stay on this page until it closes.
 *
 * The layout changing elsewhere (another window, the customizer) replaces the view, unless it's
 * what this one sent.
 */
import { untrack } from 'svelte'
import { makeView, type ViewConfig } from '../core/view'
import type { Field } from '../core/model'
import { savedCopy } from '../view-draft'
import { PAGE_FILTER, pageRelation, tabViewSettings, thisPageRule, type PageTab } from './layout'

export type TabViewOptions = {
	/** The tab as the layout has it now. */
	tab: () => PageTab
	/** The tab's relation (a two-way `ref` of the page's database). */
	field: () => Field
	/** The page as its related rows refer to it (`kind:id`). */
	self: () => string
	/** The related database's properties. */
	fields: () => Field[]
	/** Keeps the tab's view settings in the layout; left out, changes stay on this page. */
	save?: (view: Record<string, unknown>) => void
	saveAfter?: number
}

/** The settings a tab keeps: the view without its scope, page, search, or its id and name (the tab's), marked as one whose filter says which rows it shows (layout's PAGE_FILTER). */
export function keptView(view: ViewConfig): Record<string, unknown> {
	const { scope: _s, page: _p, id: _i, name: _n, ...rest } = savedCopy(view, undefined)
	const { search: _q, ...kept } = rest
	return { ...kept, [PAGE_FILTER]: true } as Record<string, unknown>
}

/**
 * A relation tab's first view: a table of the related rows, filtered to those whose relation back
 * to the page contains This Page (layout's pageRelation; none, no filter), that relation hidden
 * (it's this page on every row). `kind`: the page's rows' kind, to find a relation back when the
 * tab's own other end isn't among `fields`.
 */
export function firstTabView(field: Field, fields: Field[], kind?: string): Record<string, unknown> {
	const back = pageRelation(field, fields, kind)
	const v = makeView(fields)
	v.fields = v.fields.map((p) => (p.id === back ? { ...p, hidden: true } : p))
	if (back) v.filters = [thisPageRule(back)]
	return keptView(v)
}

export class TabView {
	view = $state<ViewConfig>() as ViewConfig
	/** The settings last taken from the layout or sent to it (keptView JSON). */
	#known = ''
	/** What this view sent, oldest first: their echoes coming back aren't changes from elsewhere. */
	#sent: string[] = []
	#timer: ReturnType<typeof setTimeout> | null = null
	#stop: () => void

	constructor(readonly o: TabViewOptions) {
		this.view = this.#build(untrack(() => o.tab().view))
		this.#known = JSON.stringify(keptView(this.view))
		this.#stop = $effect.root(() => {
			// The layout's settings changed (elsewhere): take them, unless they're this view's own.
			$effect(() => {
				const from = o.tab().view
				const at = JSON.stringify(keptView(this.#build(from)))
				untrack((): void => {
					const echo = this.#sent.indexOf(at)
					if (echo >= 0) return void this.#sent.splice(0, echo + 1)
					if (at === this.#known) return
					this.#known = at
					this.#sent = []
					const search = this.view.search
					this.view = { ...this.#build(from), search }
				})
			})
			// The view's page follows the page (another row in the same pane).
			$effect(() => {
				const page = o.self()
				untrack(() => {
					if (this.view.page !== page) this.view.page = page
				})
			})
			// A change made here: sent a moment after the last one.
			$effect(() => {
				const now = JSON.stringify(keptView(this.view))
				untrack(() => this.#changed(now))
			})
		})
	}

	#build(from: Record<string, unknown> | undefined): ViewConfig {
		const t = this.o.tab()
		// A view kept before This Page reads with the rule its tab stood for (layout's tabViewSettings).
		const { [PAGE_FILTER]: _mark, ...base } = tabViewSettings(from, this.o.field()) ?? firstTabView(this.o.field(), this.o.fields())
		const made = makeView(this.o.fields())
		return { ...made, ...(structuredClone($state.snapshot(base)) as Partial<ViewConfig>), id: `tab-${t.id}`, name: t.name || this.o.field().name, search: '', page: this.o.self() }
	}

	#changed(now: string) {
		// Not before the related database's properties are in: a view made without them is no setting.
		if (now === this.#known || !this.o.save || !this.o.fields().length) return
		if (this.#timer) clearTimeout(this.#timer)
		this.#timer = setTimeout(() => {
			this.#timer = null
			const json = JSON.stringify(keptView(this.view))
			if (json === this.#known) return
			this.#send(json)
		}, this.o.saveAfter ?? 400)
	}

	#send(json: string) {
		this.#known = json
		this.#sent = [...this.#sent.slice(-9), json]
		this.o.save?.(JSON.parse(json))
	}

	/** Sends a change still waiting, then stops listening. */
	destroy() {
		if (this.#timer) {
			clearTimeout(this.#timer)
			this.#timer = null
			const json = JSON.stringify(keptView(this.view))
			if (json !== this.#known) this.#send(json)
		}
		this.#stop()
	}
}
