import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ViewModel } from '../view-model.svelte'
import { holdsTouch, LONG_PRESS_MS, setDropLook } from '@parasolui/ui/drag'
import { dragItems, dropSpot, ROW_DROP } from './item-drag'
import { pressItem } from './items'

function pointer(type: string, clientX = 0, clientY = 0) {
	return Object.assign(new Event(type), { clientX, clientY }) as PointerEvent
}
const at = (el: HTMLElement, x: number, y: number, w: number, h: number) => (el.getBoundingClientRect = () => new DOMRect(x, y, w, h))

/**
 * A board: column "a" holds card 1, column "b" is empty but for its New row. Each column's drop
 * zone has 8px side and bottom padding (as Cards.svelte's .dv-cards does) and starts at y 40.
 */
function board() {
	const root = document.body.appendChild(document.createElement('div'))
	const zone = (key: string, x: number) => {
		const z = root.appendChild(document.createElement('div'))
		z.dataset.dropGroup = key
		z.style.padding = '0 8px 8px'
		at(z, x, 40, 260, 400)
		Object.defineProperty(z, 'clientWidth', { value: 260 })
		return z
	}
	const a = zone('a', 0)
	const b = zone('b', 300)
	const card = a.appendChild(document.createElement('div'))
	card.dataset.rowId = '1'
	card.dataset.group = 'a'
	at(card, 8, 40, 244, 60)
	const neu = b.appendChild(document.createElement('div'))
	neu.textContent = 'New'
	at(neu, 308, 40, 244, 32)
	return { root, a, b, card }
}

function vmFor() {
	return { rowsFor: (id: string) => [id], canMoveRows: true, result: { groups: [] }, moveRowsBefore: vi.fn() } as unknown as ViewModel & { moveRowsBefore: ReturnType<typeof vi.fn> }
}

afterEach(() => {
	window.dispatchEvent(pointer('pointerup'))
	document.body.innerHTML = ''
})

describe('dragItems', () => {
	it("puts the line in an empty column where the card lands, above New, as wide as a card", () => {
		const { root, b } = board()
		document.elementFromPoint = () => b
		const vm = vmFor()
		dragItems(pointer('pointerdown', 20, 60), { vm, id: '1', root, flow: 'y' })
		window.dispatchEvent(pointer('pointermove', 400, 200))
		const line = document.querySelector<HTMLElement>('[data-testid="drop-line"]')!
		expect(line.style.display).toBe('block')
		// The card's inset and width (the zone's padding), 3px above where it lands: above New, not across it.
		expect(line.style.left).toBe('308px')
		expect(line.style.width).toBe('244px')
		expect(line.style.top).toBe('37px')
		window.dispatchEvent(pointer('pointerup', 400, 200))
		expect(vm.moveRowsBefore).toHaveBeenCalledWith(['1'], null, { from: 'a', to: 'b' })
	})

	it("Esc cancels: the ghost and line go, the card isn't dimmed, and nothing moves", () => {
		const { root, b, card } = board()
		document.elementFromPoint = () => b
		const vm = vmFor()
		dragItems(pointer('pointerdown', 20, 60), { vm, id: '1', root, flow: 'y' })
		window.dispatchEvent(pointer('pointermove', 400, 200))
		expect(document.querySelector('[data-testid="drag-ghost"]')).not.toBeNull()
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
		expect(document.querySelector('[data-testid="drag-ghost"]')).toBeNull()
		expect(document.querySelector('[data-testid="drop-line"]')).toBeNull()
		expect(document.documentElement.classList.contains('parasol-dragging')).toBe(false)
		expect(card.classList.contains('parasol-lifted')).toBe(false)
		window.dispatchEvent(pointer('pointerup', 400, 200))
		expect(vm.moveRowsBefore).not.toHaveBeenCalled()
	})
})

describe('dragging rows out of the view (rowDrop)', () => {
	/** A sidebar outside the view with two folders that take rows, one that takes none. */
	function sidebar() {
		const side = document.body.appendChild(document.createElement('nav'))
		const folder = (id: string) => {
			const f = side.appendChild(document.createElement('div'))
			f.setAttribute(ROW_DROP, id)
			return f
		}
		return { work: folder('work'), locked: folder('locked') }
	}
	const rowDropVm = (canDragRows: boolean) => {
		const drop = vi.fn()
		const vm = Object.assign(vmFor(), { canDragRows, rowDrop: { accepts: (_rows: string[], to: string) => to !== 'locked', drop } })
		return { vm, drop }
	}

	it('rings the target it is over, drops there, and moves nothing in the view', () => {
		const { root, card } = board()
		const { work } = sidebar()
		const { vm, drop } = rowDropVm(true)
		document.elementFromPoint = () => work
		dragItems(pointer('pointerdown', 20, 60), { vm, id: '1', root, flow: 'y' })
		window.dispatchEvent(pointer('pointermove', 600, 300))
		expect(work.hasAttribute('data-drop-inside')).toBe(true)
		expect(document.querySelector<HTMLElement>('[data-testid="drop-line"]')!.style.display).not.toBe('block')
		window.dispatchEvent(pointer('pointerup', 600, 300))
		expect(drop).toHaveBeenCalledWith(['1'], 'work')
		expect(vm.moveRowsBefore).not.toHaveBeenCalled()
		expect(work.hasAttribute('data-drop-inside')).toBe(false)
		expect(card.classList.contains('parasol-lifted')).toBe(false)
	})

	it('a target that refuses the rows is neither ringed nor dropped on; Esc drops nowhere', () => {
		const { root } = board()
		const { work, locked } = sidebar()
		const { vm, drop } = rowDropVm(true)
		document.elementFromPoint = () => locked
		dragItems(pointer('pointerdown', 20, 60), { vm, id: '1', root, flow: 'y' })
		window.dispatchEvent(pointer('pointermove', 600, 300))
		expect(locked.hasAttribute('data-drop-inside')).toBe(false)
		window.dispatchEvent(pointer('pointerup', 600, 300))
		expect(drop).not.toHaveBeenCalled()
		document.elementFromPoint = () => work
		dragItems(pointer('pointerdown', 20, 60), { vm, id: '1', root, flow: 'y' })
		window.dispatchEvent(pointer('pointermove', 600, 300))
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
		window.dispatchEvent(pointer('pointerup', 600, 300))
		expect(drop).not.toHaveBeenCalled()
		expect(work.hasAttribute('data-drop-inside')).toBe(false)
	})

	it('in a view whose rows can’t move, a press still drags them out, but never to a place in the view', () => {
		const { root, b, card } = board()
		const { work } = sidebar()
		const { vm, drop } = rowDropVm(false)
		const open = vi.fn()
		Object.assign(vm, { view: { kind: 'list' }, open, sel: { isRow: () => false, pickRow: () => {}, clear: () => {}, rowAnchor: null } })
		const press = Object.assign(pointer('pointerdown', 20, 60), { button: 0, pointerType: 'mouse' })
		Object.defineProperty(press, 'target', { value: card })
		document.elementFromPoint = () => b
		pressItem(press, vm as unknown as ViewModel, '1', root, 'y')
		window.dispatchEvent(pointer('pointermove', 400, 200))
		expect(document.querySelector<HTMLElement>('[data-testid="drop-line"]')!.style.display).not.toBe('block')
		document.elementFromPoint = () => work
		window.dispatchEvent(pointer('pointermove', 600, 300))
		window.dispatchEvent(pointer('pointerup', 600, 300))
		expect(drop).toHaveBeenCalledWith(['1'], 'work')
		expect(vm.moveRowsBefore).not.toHaveBeenCalled()
		expect(open).not.toHaveBeenCalled()
	})
})

describe('dragItems and pressItem on a touch screen', () => {
	const touch = (type: string, clientX = 0, clientY = 0) => Object.assign(pointer(type, clientX, clientY), { pointerType: 'touch', button: 0 })
	afterEach(() => vi.useRealTimers())

	/** A view model that also opens rows and menus. */
	function touchVm() {
		const picked: string[] = []
		return Object.assign(vmFor(), {
			canDragRows: true,
			view: { kind: 'board' },
			menu: null as unknown,
			open: vi.fn(),
			sel: { isRow: (id: string) => picked.includes(id), pickRow: (id: string) => picked.splice(0, picked.length, id), clear: () => picked.splice(0), rowAnchor: null as string | null },
		})
	}
	/** A press on the card itself, as the layout's pointerdown hands it over. */
	function press(card: HTMLElement, x: number, y: number) {
		const e = touch('pointerdown', x, y)
		Object.defineProperty(e, 'target', { value: card })
		return e
	}

	it('held, then dragged, moves the card to the column it lands in, and closes the menu the hold opened', () => {
		vi.useFakeTimers()
		const { root, b, card } = board()
		const off = holdsTouch(root)
		document.elementFromPoint = () => b
		const vm = touchVm()
		pressItem(press(card, 20, 60), vm as unknown as ViewModel, '1', root, 'y')
		vi.advanceTimersByTime(LONG_PRESS_MS)
		expect(vm.menu).toEqual({ x: 20, y: 60, row: '1', field: undefined })
		// The page doesn't scroll under the held finger.
		const scroll = new Event('touchmove', { bubbles: true, cancelable: true })
		card.dispatchEvent(scroll)
		expect(scroll.defaultPrevented).toBe(true)
		window.dispatchEvent(touch('pointermove', 400, 200))
		expect(vm.menu).toBeNull()
		window.dispatchEvent(touch('pointerup', 400, 200))
		expect(vm.moveRowsBefore).toHaveBeenCalledWith(['1'], null, { from: 'a', to: 'b' })
		expect(vm.open).not.toHaveBeenCalled()
		off()
	})

	it("a long press opens the card's menu, and doesn't also open the card", () => {
		vi.useFakeTimers()
		const { root, card } = board()
		const vm = touchVm()
		pressItem(press(card, 20, 60), vm as unknown as ViewModel, '1', root, 'y')
		vi.advanceTimersByTime(LONG_PRESS_MS)
		window.dispatchEvent(touch('pointerup', 20, 60))
		expect(vm.menu).toEqual({ x: 20, y: 60, row: '1', field: undefined })
		expect(vm.sel.isRow('1')).toBe(true)
		expect(vm.open).not.toHaveBeenCalled()
		expect(vm.moveRowsBefore).not.toHaveBeenCalled()
	})

	it('a tap opens the card; a swipe scrolls and does neither', () => {
		vi.useFakeTimers()
		const { root, card } = board()
		const vm = touchVm()
		pressItem(press(card, 20, 60), vm as unknown as ViewModel, '1', root, 'y')
		window.dispatchEvent(touch('pointerup', 20, 60))
		expect(vm.open).toHaveBeenCalledWith('1')

		vm.open.mockClear()
		pressItem(press(card, 20, 60), vm as unknown as ViewModel, '1', root, 'y')
		window.dispatchEvent(touch('pointermove', 20, 160))
		window.dispatchEvent(touch('pointercancel', 20, 160))
		vi.advanceTimersByTime(LONG_PRESS_MS)
		expect(vm.open).not.toHaveBeenCalled()
		expect(vm.menu).toBeNull()
		expect(vm.moveRowsBefore).not.toHaveBeenCalled()
	})

	it('a drag the browser takes over (pointercancel) moves nothing', () => {
		const { root, b } = board()
		document.elementFromPoint = () => b
		const vm = vmFor()
		dragItems(pointer('pointerdown', 20, 60), { vm, id: '1', root, flow: 'y' })
		window.dispatchEvent(pointer('pointermove', 400, 200))
		window.dispatchEvent(pointer('pointercancel', 400, 200))
		expect(vm.moveRowsBefore).not.toHaveBeenCalled()
		expect(document.querySelector('[data-testid="drop-line"]')).toBeNull()
	})
})

/** A column ("a") of three 60px cards, 8px apart, from y 40. */
function column() {
	const root = document.body.appendChild(document.createElement('div'))
	const zone = root.appendChild(document.createElement('div'))
	zone.dataset.dropGroup = 'a'
	zone.style.rowGap = '8px'
	at(zone, 0, 40, 260, 400)
	const cards = ['1', '2', '3'].map((id, i) => {
		const c = zone.appendChild(document.createElement('div'))
		c.dataset.rowId = id
		c.dataset.group = 'a'
		at(c, 8, 40 + i * 68, 244, 60)
		return c
	})
	document.elementFromPoint = () => zone
	return { root, cards }
}

// The 'gap' drop look (a choice still open): the cards after the drop slide apart by the
// held card's height and the column's gap, in place of the line; the line stays the default.
describe("dragItems: the 'gap' drop look", () => {
	afterEach(() => setDropLook('line'))

	it('opens a gap where the card lands, and shows no line', () => {
		setDropLook('gap')
		const { root, cards } = column()
		const vm = { ...vmFor(), result: { groups: null } } as unknown as ReturnType<typeof vmFor>
		dragItems(pointer('pointerdown', 20, 60), { vm, id: '1', root, flow: 'y' })
		// Past card 2's middle: card 1 lands before card 3, so card 3 slides down.
		window.dispatchEvent(pointer('pointermove', 20, 150))
		expect(cards[1].style.transform).toBe('')
		expect(cards[2].style.transform).toBe('translateY(68px)')
		expect(document.querySelector<HTMLElement>('[data-testid="drop-line"]')!.style.display).toBe('none')
		// Back over its own place: nothing needs to move.
		window.dispatchEvent(pointer('pointermove', 20, 50))
		expect(cards[2].style.transform).toBe('')
		window.dispatchEvent(pointer('pointermove', 20, 150))
		window.dispatchEvent(pointer('pointerup', 20, 150))
		// Released: the cards are put back at once, and the move lays them out.
		expect(cards[2].style.transform).toBe('')
		expect(vm.moveRowsBefore).toHaveBeenCalledWith(['1'], '3', undefined)
	})

	it('finds the drop where the cards sit, not where they slid to', () => {
		setDropLook('gap')
		const { root, cards } = column()
		const vm = { ...vmFor(), result: { groups: null } } as unknown as ReturnType<typeof vmFor>
		dragItems(pointer('pointerdown', 20, 60), { vm, id: '1', root, flow: 'y' })
		window.dispatchEvent(pointer('pointermove', 20, 150))
		// jsdom's boxes don't move with the transform: give card 3 the box it slid to.
		at(cards[2], 8, 176 + 68, 244, 60)
		// Past where card 3's middle sits (206), though not past where it slid to (274): the drop is
		// at the end, and card 3 slides back.
		window.dispatchEvent(pointer('pointermove', 20, 220))
		expect(cards[2].style.transform).toBe('')
	})

	it("keeps the line by default", () => {
		const { root, cards } = column()
		dragItems(pointer('pointerdown', 20, 60), { vm: { ...vmFor(), result: { groups: null } } as unknown as ReturnType<typeof vmFor>, id: '1', root, flow: 'y' })
		window.dispatchEvent(pointer('pointermove', 20, 150))
		expect(cards[2].style.transform).toBe('')
		expect(document.querySelector<HTMLElement>('[data-testid="drop-line"]')!.style.display).toBe('block')
	})
})

/**
 * A board with sub-groups: column "a" drawn twice, once in sub-group "red" (card 1) and once under
 * it in sub-group "blue" (cards 2 and 3), and column "b" in "blue", empty. Two zones share a group key.
 */
function subgroups() {
	const root = document.body.appendChild(document.createElement('div'))
	const zone = (group: string, sub: string, x: number, y: number) => {
		const z = root.appendChild(document.createElement('div'))
		z.dataset.dropGroup = group
		z.dataset.dropSubgroup = sub
		z.style.padding = '0 8px 8px'
		z.style.rowGap = '8px'
		at(z, x, y, 260, 200)
		Object.defineProperty(z, 'clientWidth', { value: 260 })
		return z
	}
	const card = (z: HTMLElement, id: string, y: number) => {
		const c = z.appendChild(document.createElement('div'))
		c.dataset.rowId = id
		c.dataset.group = z.dataset.dropGroup
		at(c, 8, y, 244, 60)
		return c
	}
	const redA = zone('a', 'red', 0, 40)
	const blueA = zone('a', 'blue', 0, 300)
	const blueB = zone('b', 'blue', 300, 300)
	return { root, redA, blueA, blueB, cards: [card(redA, '1', 40), card(blueA, '2', 300), card(blueA, '3', 368)] }
}
const subVm = (canMoveSubgroup = true) => ({ ...vmFor(), canMoveSubgroup }) as unknown as ReturnType<typeof vmFor>

describe('dragItems: a board with sub-groups', () => {
	afterEach(() => setDropLook('line'))

	it('a drop in another sub-group\'s column gives both, with the line in the column under the pointer', () => {
		const { root, blueB } = subgroups()
		document.elementFromPoint = () => blueB
		const vm = subVm()
		dragItems(pointer('pointerdown', 20, 60), { vm, id: '1', root, flow: 'y' })
		window.dispatchEvent(pointer('pointermove', 400, 350))
		const line = document.querySelector<HTMLElement>('[data-testid="drop-line"]')!
		expect(line.style.display).toBe('block')
		expect(line.style.left).toBe('308px')
		expect(line.style.top).toBe('297px')
		window.dispatchEvent(pointer('pointerup', 400, 350))
		expect(vm.moveRowsBefore).toHaveBeenCalledWith(['1'], null, { from: 'a', to: 'b' }, { from: 'red', to: 'blue' })
	})

	it('a drop down the same column lands in the sub-group under the pointer, not the first with that column\'s key', () => {
		const { root, blueA } = subgroups()
		document.elementFromPoint = () => blueA
		const vm = subVm()
		dragItems(pointer('pointerdown', 20, 60), { vm, id: '1', root, flow: 'y' })
		// Over card 3's top half, in Blue: before card 3.
		window.dispatchEvent(pointer('pointermove', 20, 380))
		const line = document.querySelector<HTMLElement>('[data-testid="drop-line"]')!
		expect(line.style.display).toBe('block')
		expect(line.style.top).toBe('365px')
		window.dispatchEvent(pointer('pointerup', 20, 380))
		expect(vm.moveRowsBefore).toHaveBeenCalledWith(['1'], '3', { from: 'a', to: 'a' }, { from: 'red', to: 'blue' })
	})

	it("the 'gap' look opens the gap in that sub-group's column", () => {
		setDropLook('gap')
		const { root, blueA, cards } = subgroups()
		document.elementFromPoint = () => blueA
		const vm = subVm()
		dragItems(pointer('pointerdown', 20, 60), { vm, id: '1', root, flow: 'y' })
		window.dispatchEvent(pointer('pointermove', 20, 380))
		// Card 3 slides down by the held card's height and the gap; card 2, above the drop, stays.
		expect(cards[1].style.transform).toBe('')
		expect(cards[2].style.transform).toBe('translateY(68px)')
		expect(document.querySelector<HTMLElement>('[data-testid="drop-line"]')!.style.display).toBe('none')
	})

	it('a drop back in its own column and sub-group is a reorder there, with both named', () => {
		const { root, redA } = subgroups()
		const two = redA.appendChild(document.createElement('div'))
		two.dataset.rowId = '4'
		two.dataset.group = 'a'
		at(two, 8, 108, 244, 60)
		document.elementFromPoint = () => redA
		const vm = subVm()
		dragItems(pointer('pointerdown', 20, 60), { vm, id: '1', root, flow: 'y' })
		window.dispatchEvent(pointer('pointermove', 20, 160))
		window.dispatchEvent(pointer('pointerup', 20, 160))
		expect(vm.moveRowsBefore).toHaveBeenCalledWith(['1'], null, { from: 'a', to: 'a' }, { from: 'red', to: 'red' })
	})

	it('a sub-group that can\'t take the card shows no line and takes no drop', () => {
		const { root, blueB } = subgroups()
		document.elementFromPoint = () => blueB
		const vm = subVm(false)
		dragItems(pointer('pointerdown', 20, 60), { vm, id: '1', root, flow: 'y' })
		window.dispatchEvent(pointer('pointermove', 400, 350))
		expect(document.querySelector<HTMLElement>('[data-testid="drop-line"]')!.style.display).not.toBe('block')
		window.dispatchEvent(pointer('pointerup', 400, 350))
		expect(vm.moveRowsBefore).not.toHaveBeenCalled()
	})
})

// Nesting (vm.canNest): the middle of a row takes what's held as its sub-items; its edges keep the line.
describe('dragItems: nesting sub-items', () => {
	/** Rows 1, 2, 3, where 2 is a sub-item of 1. */
	function nestVm() {
		const parent: Record<string, string | null> = { '1': null, '2': '1', '3': null }
		return { ...vmFor(), result: { groups: null }, canNest: true, parentOf: (r: string) => parent[r] ?? null, subtreeOf: (ids: string[]) => (ids.includes('1') ? ['2'] : []) } as unknown as ReturnType<typeof vmFor>
	}

	it('a drop on the middle of a row marks it and goes into it; its sub-items lift with a parent', () => {
		const { root, cards } = column()
		const vm = nestVm()
		dragItems(pointer('pointerdown', 20, 196), { vm, id: '3', root, flow: 'y' })
		// Card 1's middle (40–100: 55–85).
		window.dispatchEvent(pointer('pointermove', 20, 70))
		expect(cards[0].classList.contains('parasol-drop-into')).toBe(true)
		expect(document.querySelector<HTMLElement>('[data-testid="drop-line"]')!.style.display).toBe('none')
		window.dispatchEvent(pointer('pointerup', 20, 70))
		expect(cards[0].classList.contains('parasol-drop-into')).toBe(false)
		expect(vm.moveRowsBefore).toHaveBeenCalledWith(['3'], null, undefined, undefined, { parent: '1' })
	})

	it("a drop before a row takes its parent; a parent can't go under its own sub-item", () => {
		const { root } = column()
		const vm = nestVm()
		dragItems(pointer('pointerdown', 20, 196), { vm, id: '3', root, flow: 'y' })
		// Card 2's top quarter (108–123): before 2, under 1.
		window.dispatchEvent(pointer('pointermove', 20, 112))
		window.dispatchEvent(pointer('pointerup', 20, 112))
		expect(vm.moveRowsBefore).toHaveBeenCalledWith(['3'], '2', undefined, undefined, { parent: '1' })

		const vm2 = nestVm()
		dragItems(pointer('pointerdown', 20, 60), { vm: vm2, id: '1', root, flow: 'y' })
		expect(root.querySelector('[data-row-id="2"]')!.classList.contains('parasol-lifted')).toBe(false)
		window.dispatchEvent(pointer('pointermove', 20, 190))
		// Card 2 goes with card 1 (lifted), so the drop lands among the rest: card 3's top.
		expect(root.querySelector('[data-row-id="2"]')!.classList.contains('parasol-lifted')).toBe(true)
		window.dispatchEvent(pointer('pointerup', 20, 190))
		expect(vm2.moveRowsBefore).toHaveBeenCalledWith(['1'], '3', undefined, undefined, { parent: null })
	})
})

describe('dropSpot', () => {
	it("gives a host's own drag the same spot and line dragItems would use", () => {
		const { root, b } = board()
		document.elementFromPoint = () => b
		const spot = dropSpot(root, 400, 200, 'y', ['1'])
		expect(spot).toMatchObject({ group: 'b', before: null, stay: false })
		// The same line as the drag test above: the card's inset and width, 3px above where it lands.
		expect(spot!.line).toMatchObject({ x: 308, w: 244, y: 37 })
	})
})
