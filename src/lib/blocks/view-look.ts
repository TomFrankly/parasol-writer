/**
 * View Options for one of a Notes workspace's lists: the same settings a Markdown workspace's list
 * has (list-look.svelte.ts), read from and written to the kit's view. A list's date is its Last
 * edited, its preview the note's opening words. A folder's view that nobody has changed takes the
 * Markdown list's look (`firstLook`).
 */
import { switchKind, type ViewModel } from '@parasolui/views'
import { cardPreview, type Field, type FieldPref, type ViewConfig } from '@parasolui/views/core'
import { LIST_LOOK, type CardSize, type ListLook, type LookControl } from '../workspace/list-look.svelte'

const SIZE = { s: 'small', m: 'medium', l: 'large' } as const
const SIZE_OF: Record<CardSize, 's' | 'm' | 'l'> = { small: 's', medium: 'm', large: 'l' }
type Rows = Pick<ListLook, 'dateAbove' | 'wrapTitles' | 'preview' | 'empty'>

function rowsOf(view: ViewConfig): Rows {
	const l = view.list
	return {
		dateAbove: l?.asidePlace === 'above',
		// With no set lines a title takes all it needs.
		wrapTitles: l?.lines ? (l.titleLines ?? 1) > 1 : l?.titleLines !== 1,
		preview: l?.lines === 3 && l.preview ? (l.previewLines ?? 1) : 0,
		empty: !!l?.empty,
	}
}
function setRows(view: ViewConfig, r: Rows) {
	// The date is at the title, so the line under it is the tags': Created, which every note has, would always take it.
	if (!view.list?.aside) hide(view, 'created', true)
	view.list = {
		...view.list,
		aside: view.list?.aside ?? 'edited',
		asidePlace: r.dateAbove ? 'above' : undefined,
		titleLines: r.wrapTitles ? 2 : 1,
		lines: r.preview ? 3 : 2,
		preview: r.preview ? 'content' : undefined,
		previewLines: r.preview > 1 ? (r.preview as 2 | 3) : undefined,
		empty: r.empty ? 'icon-name' : undefined,
	}
}
function hide(view: ViewConfig, id: string, hidden: boolean) {
	const f = view.fields.find((x) => x.id === id)
	if (f) f.hidden = hidden || undefined
}

/** Gives a list nobody has set up the look a Markdown workspace's starts with. */
export function firstLook(view: ViewConfig): ViewConfig {
	if (view.kind === 'list' && !view.list) setRows(view, LIST_LOOK)
	return view
}

const columnOf = (f: Field) => !f.primary && !f.pageIcon && !f.pageCover

/** `done`: the panel closes (the full settings open in its place). */
export function viewLook(vm: ViewModel, done?: () => void): LookControl {
	const view = vm.view
	return {
		get look() {
			const kind = view.kind
			return {
				...rowsOf(view),
				layout: kind === 'list' || kind === 'gallery' || kind === 'table' ? kind : null,
				gallery: { size: SIZE[view.gallery.size], preview: cardPreview(view).kind !== 'none' },
				table: { hidden: view.fields.filter((f) => f.hidden).map((f) => f.id) },
			}
		},
		set({ layout, gallery, ...rows }) {
			if (layout) {
				const first = layout === 'gallery' && view.kind !== 'gallery' && !view.layouts?.gallery
				switchKind(vm, layout)
				firstLook(view)
				// Its first cards show the note's opening words, as a Markdown workspace's do. A new view starts
				// with the Cover property as its preview, which leaves a note with no cover an empty box.
				if (first && !view.gallery.preview) {
					view.gallery.cover = null
					view.gallery.preview = 'content'
				}
			}
			if (gallery) {
				view.gallery.size = SIZE_OF[gallery.size]
				if (gallery.preview !== (cardPreview(view).kind !== 'none')) {
					view.gallery.cover = null
					view.gallery.preview = gallery.preview ? 'content' : undefined
				}
			}
			if (Object.keys(rows).length) setRows(view, { ...rowsOf(view), ...rows })
		},
		get columns() {
			return vm.source.fields.filter(columnOf).map((f) => ({ id: f.id, label: f.name }))
		},
		showColumn: (id, shown) => hide(view, id, !shown),
		more: () => {
			done?.()
			vm.panel = null
			vm.settings = 'root'
		},
	}
}

/**
 * The view as a phone draws it: a row is the note's name over one line (its dates, its tags),
 * whatever the look of a wider list's cards, which the same view keeps for the computer. What's
 * changed on the phone is written to the view itself.
 */
export function phoneView(view: ViewConfig): ViewConfig {
	const dated = new WeakMap<object, FieldPref>()
	const field = (f: FieldPref): FieldPref => {
		if (f.id !== 'created' && f.id !== 'edited') return f
		if (!dated.has(f)) dated.set(f, new Proxy(f, { get: (on, key) => (key === 'hidden' ? undefined : (Reflect.get(on, key) as unknown)) }))
		return dated.get(f)!
	}
	return new Proxy(view, {
		get(on, key) {
			if (key === 'list') return undefined
			if (key !== 'fields') return Reflect.get(on, key) as unknown
			return new Proxy(on.fields, {
				get: (all, i) => {
					const v = Reflect.get(all, i) as unknown
					return typeof i === 'string' && /^\d+$/.test(i) && v ? field(v as FieldPref) : v
				},
			})
		},
	})
}
