/**
 * Signs that a row is about to be opened, so an app can get its page ready first (open its
 * document's connection, fetch what its side pane shows, decode its Paper mode picture) and the
 * page shows whole in the frame it opens, with nothing filling in after (Flybase: switching pages
 * should feel instant).
 *
 * `rowIntent(onintent)` is an attachment for the element holding a view's rows (any layout: they
 * carry `data-row-id`). It calls `onintent(id)`:
 *   - at once on a press (pointerdown),
 *   - when the pointer rests on a row, or focus does, for `rest` ms (80), so sweeping across a list
 *     (or holding ↓) asks for nothing,
 * and once per row until the pointer has been on another one. Rows inside an open page (a relation's
 * own list) count as well: they open pages too.
 *
 *   <div {@attach rowIntent((id) => warm(id))}>…rows…</div>
 */
export function rowIntent(onintent: (id: string) => void, { rest = 80 }: { rest?: number } = {}) {
	return (node: HTMLElement) => {
		let last: string | null = null
		let timer: ReturnType<typeof setTimeout> | undefined
		const rowOf = (t: EventTarget | null): string | null => {
			const el = t instanceof Element ? t.closest<HTMLElement>('[data-row-id]') : null
			return el && node.contains(el) ? (el.dataset.rowId ?? null) : null
		}
		const now = (id: string | null) => {
			clearTimeout(timer)
			if (!id || id === last) return
			last = id
			onintent(id)
		}
		const resting = (e: Event) => {
			const id = rowOf(e.target)
			if (id === last) return
			clearTimeout(timer)
			if (id) timer = setTimeout(() => now(id), rest)
		}
		const down = (e: PointerEvent) => now(rowOf(e.target))
		const out = (e: PointerEvent) => {
			if (!rowOf(e.relatedTarget)) clearTimeout(timer)
		}
		node.addEventListener('pointerover', resting, { passive: true })
		node.addEventListener('pointerout', out, { passive: true })
		node.addEventListener('pointerdown', down, { capture: true, passive: true })
		node.addEventListener('focusin', resting)
		return () => {
			clearTimeout(timer)
			node.removeEventListener('pointerover', resting)
			node.removeEventListener('pointerout', out)
			node.removeEventListener('pointerdown', down, { capture: true })
			node.removeEventListener('focusin', resting)
		}
	}
}
