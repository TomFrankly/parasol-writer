import type { Attachment } from 'svelte/attachments'
import { isTruncated } from '../fade-truncate'
import { focusFromKeyboard, watchFocusKeys } from '../restore-focus'
import { tooltipAllowed, watchTooltipWindow } from '../components/tooltip/tooltip-rules.svelte'
import { TOOLTIP_SKIP_DELAY_MS } from '../components/tooltip/tooltip.variants'

/**
 * The desktop shells' tooltip: `{@attach shellTooltip('Reload')}` on any element inside a
 * DesktopShell, or `shellTooltip({ text: 'Fit everything', keys: '⇧1' })` with the shortcut as
 * key caps (design rule 16). The same kit Tooltip as a host's own `tooltip()` attachment, but
 * the shells have no host overlay layer, so the state lives here and ShellTooltipHost.svelte, which
 * DesktopShell renders, draws it (same look, `TOOLTIP_DELAY_MS`, skip delay, keyboard focus,
 * Escape). Text is plain text, never HTML. A native `title` is for what isn't a tooltip (an
 * iframe's name); design rule 23.
 *
 * When (tooltip-rules.svelte.ts): never while the app's Show tooltips is off
 * (`tooltips.enabled`), while the trigger's own menu is open (`aria-haspopup` and `aria-expanded="true"`), during a
 * drag, or after coming back to the window until the pointer moves. The timing: a tip waits
 * TOOLTIP_DELAY_MS (700ms). Once one has shown, the controls beside it (its toolbar, or the next
 * button along) need only a pause: the pointer still for TOOLTIP_REST_MS (100ms). Going to a control
 * anywhere else, or being off them all for TOOLTIP_SKIP_DELAY_MS (400ms), starts the wait again, so
 * crossing the window never leaves a trail of tips. A cut-off name's tip and a resize handle's
 * (`slow`) always wait in full, and never hurry the next.
 */

export type ShellTip = {
	text: string
	/** A shortcut shown as key caps after the text: '⇧1', 'Ctrl+K', ['⌘', 'K']. */
	keys?: string | readonly string[]
	/** Show only while the element's own text is cut off (fadeTruncate, an ellipsis or a clamp): the full text of a title that doesn't fit. */
	truncated?: boolean
	/** Shows over the element's other tips while it is attached (a disabled Button's reason over its name). */
	over?: boolean
	/** Always waits in full, whatever has just shown: for what the pointer crosses on its way elsewhere (a resize handle). A `truncated` tip does too. */
	slow?: boolean
	/** Shows without any wait: what a control just did (a copy's "Copied"). */
	now?: boolean
}

export type ShellTipInput = string | ShellTip | null | undefined

/** What is wanted on screen: the tip and the element it points at. */
export const shellTooltipState = $state<{ current: { tip: ShellTip; anchor: HTMLElement } | null }>({
	current: null,
})

/** Each element's tips, in the order attached: the last `over` tip shows, else the last one. When
 *  one goes (its attachment is torn down) the one under it shows again. */
const options = new WeakMap<HTMLElement, ShellTip[]>()
const topTip = (element: HTMLElement): ShellTip | undefined => {
	const list = options.get(element)
	if (!list?.length) return undefined
	return list.findLast((t) => t.over) ?? list[list.length - 1]
}
/**
 * Every element that has a tip now, for a dev tool that lists them (markup mode's Tips). Held
 * weakly: a row whose attachment never got torn down (removed from the page some other way) must
 * not be kept alive by this list, with its whole subtree and observers (runtime-tooltip-leak).
 */
const tipped = new Set<WeakRef<HTMLElement>>()
const tippedRef = new WeakMap<HTMLElement, WeakRef<HTMLElement>>()
let tippedAdds = 0
/** Drops the entries whose element is gone. */
function sweepTipped() {
	for (const ref of tipped) if (!ref.deref()) tipped.delete(ref)
}
function trackTipped(element: HTMLElement) {
	if (tippedRef.has(element)) return
	const ref = new WeakRef(element)
	tippedRef.set(element, ref)
	tipped.add(ref)
	if (++tippedAdds % 256 === 0) sweepTipped()
}
function untrackTipped(element: HTMLElement) {
	const ref = tippedRef.get(element)
	if (ref) tipped.delete(ref)
	tippedRef.delete(element)
}
/** How many elements the list of tips holds (for leak tests). */
export function shellTippedCount(): number {
	sweepTipped()
	return tipped.size
}
/** Tips changed in place by a dev tool, over what the code gave (null: no tip). */
const overrides = new WeakMap<HTMLElement, ShellTip | null>()
const tipFor = (element: HTMLElement) => (overrides.has(element) ? (overrides.get(element) ?? undefined) : topTip(element))

function normalize(input: ShellTipInput): ShellTip | null {
	if (!input) return null
	const tip = typeof input === 'string' ? { text: input } : input
	return tip.text ? tip : null
}

/** Runs now, or just after Svelte's update when called inside one (blur fires while an {#if} removes the element). */
function outsideUpdate(write: () => void) {
	if ($effect.tracking()) queueMicrotask(write)
	else write()
}

/** Until when tooltips stay away (quietShellTooltips). */
let quietUntil = 0
const now = () => Date.now()

/**
 * No tooltip shows for `ms` (520 by default), and the open one closes: for a moment when the
 * layout moves under a still pointer, so stray tips don't flash (Focus mode turning on or
 * off).
 */
export function quietShellTooltips(ms = 520) {
	quietUntil = Math.max(quietUntil, now() + ms)
	shellTooltipState.current = null
}

/** A tip that always waits in full. */
const isSlow = (tip: ShellTip | null | undefined): boolean => !!(tip?.slow || tip?.truncated)

/**
 * Warm: a tip has shown, and since then the pointer has only been on controls beside each other,
 * never off them all for TOOLTIP_SKIP_DELAY_MS. While warm, the next tip needs only a pause
 * (ShellTooltipHost).
 */
let warm = false
/** The control the warm spell is at: the next has to be beside it. */
let warmAt: HTMLElement | null = null
/** How far apart two controls of one group can be (px). */
const BESIDE = 24
/** Whether `b` belongs with `a`: in the same toolbar or tab strip, or next to it in a row or a column. */
function beside(a: HTMLElement, b: HTMLElement): boolean {
	const bar = a.closest('[role="toolbar"], [role="tablist"]')
	if (bar?.contains(b)) return true
	const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()]
	const x = Math.max(p.left, q.left) - Math.min(p.right, q.right)
	const y = Math.max(p.top, q.top) - Math.min(p.bottom, q.bottom)
	return (x <= BESIDE && y < 0) || (y <= BESIDE && x < 0)
}
function chill() {
	clearTimeout(coolTimer)
	warm = false
	warmAt = null
}
/** The pointer came onto a control: a warm spell goes on beside the last one, and ends anywhere else. */
function warmTo(element: HTMLElement) {
	if (!warm) return
	if (warmAt === element || (warmAt?.isConnected && beside(warmAt, element))) warmAt = element
	else chill()
}
let coolTimer: ReturnType<typeof setTimeout> | undefined
/** The tooltip control under the pointer now, if any. */
let under: HTMLElement | null = null
function cool() {
	clearTimeout(coolTimer)
	if (warm) coolTimer = setTimeout(chill, TOOLTIP_SKIP_DELAY_MS)
}
/** `element`'s tip is on screen (ShellTooltipHost calls it): the controls beside it need only a pause. */
export function noteShellTipShown(element: HTMLElement): void {
	if (isSlow(tipFor(element))) return
	warm = true
	warmAt = element
	clearTimeout(coolTimer)
}
/** Whether `element`'s tip needs only a pause of the pointer (see `warm`). */
export const shellTipWarm = (element: HTMLElement): boolean => warm && !isSlow(tipFor(element)) && (warmAt === element || (!!warmAt?.isConnected && beside(warmAt, element)))

const windows = new WeakSet<Window>()
function watchWindow(win: Window | null) {
	if (!win || windows.has(win)) return
	windows.add(win)
	watchTooltipWindow(win)
	// Leaving the window (another tab or app) closes the tip; it comes back only when the pointer moves.
	win.addEventListener('blur', () => {
		under = null
		hideShellTooltip()
	})
}

function show(element: HTMLElement) {
	outsideUpdate(() => {
		const tip = tipFor(element)
		if (!tip || document.body.classList.contains('drag-drop-active') || now() < quietUntil || !tooltipAllowed(element)) return
		if (tip.truncated && !isTruncated(element)) return
		shellTooltipState.current = { tip, anchor: element }
	})
}

function hide(element: HTMLElement) {
	outsideUpdate(() => {
		if (shellTooltipState.current?.anchor === element) shellTooltipState.current = null
	})
	if (!under) cool()
}

/**
 * The tip an element was given with `shellTooltip`, if any. For an app that draws its own tooltips
 * instead of mounting ShellTooltipHost (one tooltip system per app): it can show these too.
 */
export const shellTipOf = (element: Element): ShellTip | undefined => (element instanceof HTMLElement ? tipFor(element) : undefined)

/** Every element on the page with a shellTooltip tip (markup mode reads them all at once). */
export const shellTipped = (): HTMLElement[] => {
	sweepTipped()
	return [...tipped].map((ref) => ref.deref()).filter((el): el is HTMLElement => !!el?.isConnected)
}

/**
 * Changes an element's tip in place, over what its code gave it, until the element goes or this is
 * called with `undefined` (back to the code's tip); `null` takes the tip away. For dev tools that try
 * new words on the running app (markup mode), not for an app's own tips: those change by passing
 * shellTooltip new text.
 */
export function overrideShellTip(element: HTMLElement, text: string | null | undefined) {
	if (text === undefined) overrides.delete(element)
	else overrides.set(element, text ? { ...(topTip(element) ?? {}), text } : null)
	const open = shellTooltipState.current
	if (open?.anchor === element) {
		const tip = tipFor(element)
		shellTooltipState.current = tip ? { tip, anchor: element } : null
	}
}

/**
 * Shows `text` on `element` at once, for `ms`, as a copy's "Copied": an app's
 * `setKitHost({ confirmTooltip: confirmShellTip })`, which CopyButton, CodeBlock and ContentTable
 * call. The element needs no tip of its own (a docs page's inline code). The pointer moving onto
 * another control takes over, as any tip does.
 */
let confirmTimer: ReturnType<typeof setTimeout> | undefined
export function confirmShellTip(element: HTMLElement, text: string, ms = 1200) {
	warm = true
	warmAt = element
	clearTimeout(coolTimer)
	clearTimeout(confirmTimer)
	shellTooltipState.current = { tip: { text, now: true }, anchor: element }
	confirmTimer = setTimeout(() => {
		if (shellTooltipState.current?.anchor !== element) return
		const tip = tipFor(element)
		// Back to its own tip while the pointer is still on it, else nothing.
		shellTooltipState.current = tip && under === element ? { tip, anchor: element } : null
		if (!under) cool()
	}, ms)
}

/** Closes whatever tooltip is open (Escape). */
export function hideShellTooltip() {
	shellTooltipState.current = null
	if (!under) cool()
}

/** The last input was a key, not the pointer: a row highlighted now was reached from the keyboard. */
let byKeys = false

/** Per tipped element: the pointer has moved over it since it came in (a tip opens on a move, not on mouseenter alone). */
const moved = new WeakSet<HTMLElement>()
/** The last pointer to come over something was a touch (a tap's emulated mouse events say so too). */
let touch = false
const fromTouch = (event: MouseEvent) =>
	touch || !!(event as MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } }).sourceCapabilities?.firesTouchEvents

/** Each tipped element the event passes through, the target first: the elements a listener on each would hear it on. */
function tippedOn(event: Event): HTMLElement[] {
	const out: HTMLElement[] = []
	// An event that doesn't bubble reaches only its target.
	const path = event.bubbles ? event.composedPath() : [event.composedPath()[0]]
	for (const node of path) if (node instanceof HTMLElement && options.has(node)) out.push(node)
	return out
}
/** The event's own target, when it has a tip: for the events that don't bubble (focus, blur, mouseleave). */
const tippedTarget = (event: Event): HTMLElement | null => {
	const target = event.composedPath()[0]
	return target instanceof HTMLElement && options.has(target) ? target : null
}

function onMouseMove(event: MouseEvent) {
	byKeys = false
	if (fromTouch(event)) return
	for (const element of tippedOn(event)) {
		// A slow tip's element (a name, a resize handle) is no control: over it, a warm spell runs out as over the page.
		const control = !isSlow(tipFor(element))
		if (control) {
			under = element
			clearTimeout(coolTimer)
		}
		// Opens when the pointer moves over the element, not on mouseenter alone: when an overlay
		// above it closes (the command palette it opened), the browser sends mouseenter to the
		// element under a pointer that never moved, and the tip came back unasked.
		if (moved.has(element) || event.buttons) continue
		moved.add(element)
		if (control) warmTo(element)
		show(element)
	}
}
function onMouseLeave(event: MouseEvent) {
	const element = tippedTarget(event)
	if (!element) return
	moved.delete(element)
	if (under === element) under = null
	if (!fromTouch(event)) hide(element)
}
function onPointerEnter(event: PointerEvent) {
	touch = event.pointerType === 'touch'
}
function onPress(event: Event) {
	byKeys = false
	for (const element of tippedOn(event)) hide(element)
}
// Keyboard focus only: a click also focuses, and must not bring the tooltip back; nor does focus
// that code put back when a dialog or menu closed.
function onFocus(event: FocusEvent) {
	const element = tippedTarget(event)
	if (element && focusFromKeyboard(element)) show(element)
}
function onBlur(event: FocusEvent) {
	const element = tippedTarget(event)
	if (element) hide(element)
}
function onKeyDown(event: KeyboardEvent) {
	byKeys = true
	if (event.key === 'Enter' || event.key === ' ') for (const element of tippedOn(event)) hide(element)
}

/**
 * One set of listeners per document, not eight per tipped element: a table of rows with tips
 * added 8 listeners a row (kit-mount.mjs). They listen in the capture phase, so they hear the
 * events the element's own listeners did, before anything below can stop them, and act on each
 * tipped element the event passes through (an element and the tipped one it sits in both hear
 * it, inner first, as listeners on each did). focus, blur, mouseleave and pointerenter don't
 * bubble, but the document still hears them on the way down.
 */
const documents = new WeakSet<Document>()
function listen(doc: Document) {
	if (documents.has(doc)) return
	documents.add(doc)
	watchWindow(doc.defaultView)
	watchFocusKeys(doc)
	const capture = { capture: true, passive: true }
	doc.addEventListener('pointerenter', onPointerEnter, capture)
	doc.addEventListener('mousemove', onMouseMove, capture)
	doc.addEventListener('mouseleave', onMouseLeave, capture)
	doc.addEventListener('pointerdown', onPress, capture)
	doc.addEventListener('dragstart', onPress, capture)
	doc.addEventListener('focus', onFocus, capture)
	doc.addEventListener('blur', onBlur, capture)
	doc.addEventListener('keydown', onKeyDown, capture)
}

/** A cut name's tip also shows while the keys highlight its row: focus is on the row or a search field, never the text. */
function followRow(element: HTMLElement): (() => void) | undefined {
	const row = element.closest<HTMLElement>('[role^="menuitem"], [role="option"]')
	if (!row) return
	const observer = new MutationObserver(() => {
		if (!row.hasAttribute('data-highlighted')) hide(element)
		else if (byKeys) show(element)
	})
	observer.observe(row, { attributes: true, attributeFilter: ['data-highlighted'] })
	return () => observer.disconnect()
}

export function shellTooltip(input: ShellTipInput): Attachment {
	return (element) => {
		const tip = normalize(input)
		if (!tip || !(element instanceof HTMLElement)) return
		options.set(element, [...(options.get(element) ?? []), tip])
		trackTipped(element)
		listen(element.ownerDocument)
		const stopFollowing = tip.truncated ? followRow(element) : undefined
		return () => {
			stopFollowing?.()
			if (under === element) under = null
			const rest = (options.get(element) ?? []).filter((t) => t !== tip)
			if (rest.length) options.set(element, rest)
			else {
				options.delete(element)
				moved.delete(element)
				untrackTipped(element)
			}
			// The tip under it takes over if this one was open; else it closes.
			queueMicrotask(() => {
				const open = shellTooltipState.current
				const next = tipFor(element)
				if (open?.anchor !== element) return
				shellTooltipState.current = next ? { tip: next, anchor: element } : null
			})
		}
	}
}
