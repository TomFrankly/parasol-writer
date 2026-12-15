/**
 * Dragging properties while a page layout is edited in place (LayoutProperties): from the
 * properties list, a group, a section or the hidden properties, onto another of them. The kit's
 * drag gesture (@parasolui/ui/drag: a press that becomes a drag past a few pixels, a ghost under the
 * pointer, a line where it lands, Esc to cancel); a press that doesn't move stays a click (the
 * property's menu, which does the same from the keyboard).
 *
 * Drop zones are elements with `data-layout-drop`: `group:<id>` (its properties, `data-layout-item`,
 * side by side: the drop lands between them), `new-group`, `section`, `list` and `hidden`. They can
 * be anywhere in the document (the properties list may be in the app's right pane), so one drag
 * reaches all of them. Groups reorder the same way by their handle, among `data-layout-group`s.
 */
import { dragFrom, dropIndex, dropLine, liftGhost, LIFTED } from '@parasolui/ui/drag'
import type { PropertyDrop } from './layout'

/** The drop a zone's `data-layout-drop` names, with the index among its properties for a group. */
export function dropOf(zone: string, index?: number): PropertyDrop | null {
	if (zone.startsWith('group:')) return { to: 'group', group: zone.slice(6), ...(index !== undefined ? { index } : {}) }
	if (zone === 'new-group' || zone === 'section' || zone === 'list' || zone === 'hidden') return { to: zone }
	return null
}

const zoneAt = (x: number, y: number) => {
	for (const el of document.elementsFromPoint(x, y)) {
		const zone = (el as HTMLElement).closest?.<HTMLElement>('[data-layout-drop]')
		if (zone) return zone
	}
	return null
}

export class PropertyDrag {
	/** The property being dragged, or the group (`group:<id>`) being moved. */
	held = $state<string | null>(null)
	/** The zone under the pointer (its `data-layout-drop`). */
	over = $state<string | null>(null)

	constructor(
		private readonly on: {
			/** A property was dropped. */
			drop: (field: string, to: PropertyDrop) => void
			/** A group was moved to `index` among the groups. */
			moveGroup?: (group: string, index: number) => void
		},
	) {}

	/** From a property's `pointerdown`. */
	press(e: PointerEvent, field: string) {
		if (e.button !== 0) return
		const el = e.currentTarget as HTMLElement
		let ghost: ReturnType<typeof liftGhost> | null = null
		let line: ReturnType<typeof dropLine> | null = null
		let target: PropertyDrop | null = null
		dragFrom(e, {
			start: () => {
				this.held = field
				ghost = liftGhost([el], e)
				line = dropLine(el)
				el.classList.add(LIFTED)
			},
			move: (ev) => {
				ghost?.move(ev)
				const zone = zoneAt(ev.clientX, ev.clientY)
				const name = zone?.dataset.layoutDrop ?? null
				this.over = name
				target = null
				line?.hide()
				if (!zone || !name) return
				if (name.startsWith('group:') && zone.dataset.layoutKind !== 'module') {
					const items = [...zone.querySelectorAll<HTMLElement>('[data-layout-item]')].filter((x) => x !== el && x.dataset.layoutItem !== field)
					const at = dropIndex(items, ev.clientX, 'x')
					target = dropOf(name, at)
					const r = (items[at] ?? items[at - 1])?.getBoundingClientRect()
					if (r) line?.show({ x: at < items.length ? r.left - 3 : r.right + 1, y: r.top, w: 2, h: r.height })
				} else target = dropOf(name)
			},
			end: (dragged, _ev, cancelled) => {
				const to = dragged && !cancelled ? target : null
				this.held = this.over = null
				el.classList.remove(LIFTED)
				line?.remove()
				ghost?.drop(to ? () => document.querySelector(`[data-layout-item="${CSS.escape(field)}"]`) : 'start')
				if (to) this.on.drop(field, to)
			},
		})
	}

	/** From a group's handle's `pointerdown`: moves it among the groups (`data-layout-group`). */
	pressGroup(e: PointerEvent, group: string) {
		if (e.button !== 0 || !this.on.moveGroup) return
		const handle = e.currentTarget as HTMLElement
		const el = handle.closest<HTMLElement>('[data-layout-group]') ?? handle
		let ghost: ReturnType<typeof liftGhost> | null = null
		let line: ReturnType<typeof dropLine> | null = null
		let at = -1
		const rest = () => [...document.querySelectorAll<HTMLElement>('[data-layout-group]')].filter((x) => x !== el)
		dragFrom(e, {
			start: () => {
				this.held = `group:${group}`
				ghost = liftGhost([el], e, { axis: 'y' })
				line = dropLine(el)
				el.classList.add(LIFTED)
			},
			move: (ev) => {
				ghost?.move(ev)
				const els = rest()
				if (!els.length) return
				at = dropIndex(els, ev.clientY, 'y')
				const r = (els[at] ?? els[at - 1]).getBoundingClientRect()
				line?.show({ x: r.left, y: at < els.length ? r.top - 4 : r.bottom + 2, w: r.width, h: 2 })
			},
			end: (dragged, _ev, cancelled) => {
				this.held = null
				el.classList.remove(LIFTED)
				line?.remove()
				const ok = dragged && !cancelled && at >= 0
				ghost?.drop(ok ? () => document.querySelector(`[data-layout-group="${CSS.escape(group)}"]`) : 'start')
				if (ok) this.on.moveGroup?.(group, at)
			},
		})
	}
}
