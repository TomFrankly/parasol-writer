/**
 * On a phone, what a wide window shows as a menu, a dropdown list or a popover comes up from the
 * bottom of the screen as a sheet, as iOS, Notion and Google Docs draw theirs: as wide as the
 * screen, as tall as its rows need, never under the keyboard. The kit's DropdownMenu (its submenus
 * and ContextMenu too), Select, Combobox and Popover attach it, so an app does nothing.
 *
 *   {@attach phoneSheet({ close: () => root?.close() })}
 *
 * Below the phone breakpoint it marks the content (`data-phone-sheet`) and Bits UI's wrapper round
 * it (`data-phone-sheet-room`), which styles/phone-sheet.css lays out, and puts a head on it: the
 * grabber and a title, with Back on a submenu's. A drag down on the head, or on a list that is at
 * its top, puts it away; so does a tap outside. Above the breakpoint it does nothing.
 *
 * `data-phone-sheet-size="full"` on the content makes it as tall as the screen allows: for a list
 * that is browsed (icons). `"page"` makes it a screen of its own, edge to edge, that slides in from
 * the side with Back in its head: for a place people go to, look round and leave (the themes).
 */
import type { Attachment } from 'svelte/attachments'
import { viewport } from './viewport.svelte'

export type PhoneSheetOptions = {
	/** Closes it: a drag down. */
	close: () => void
	/** A submenu's: Back on its head goes to the menu it came from. */
	back?: () => void
	/** Its title. Default: the content's aria-label, else its button's. None if neither has one. */
	title?: () => string | undefined
}

/** Whether menus come up as sheets now. */
export const onPhoneSheet = () => viewport.phone

/** A drag this far down (of the sheet's height), or this quick (px per ms), puts it away. */
const FAR = 0.3
const FLICK = 0.5

/** A search field. */
export const SEARCH_FIELD = 'input[type="search"], input[role="searchbox"], input[role="combobox"], [role="search"] input'

/**
 * What takes focus as a sheet opens. A search field would raise the keyboard over the list it
 * searches, so on a phone the sheet itself takes it and the field waits for a tap. A popover that is
 * there to be typed in (a name, a link) still starts in its field. Returns whether it took focus.
 */
export function focusSheet(content: HTMLElement | null | undefined): boolean {
	if (!content || !onPhoneSheet()) return false
	const field = content.querySelector<HTMLElement>('input:not([type="checkbox"], [type="radio"], [type="range"], [type="hidden"], [type="file"]), textarea')
	if (field && !field.matches(SEARCH_FIELD)) return false
	if (!content.hasAttribute('tabindex')) content.tabIndex = -1
	content.focus({ preventScroll: true })
	return true
}

const svg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>'

function nameOf(content: HTMLElement): string {
	const own = content.getAttribute('aria-label')
	if (own) return own
	const by = content.id ? document.querySelector(`[aria-controls~="${CSS.escape(content.id)}"]`) : null
	// A field's button is named with its value ("Font: Georgia"): the title is the name.
	return by?.getAttribute('aria-label')?.replace(/:\s.*$/, '') ?? ''
}

/** What a row is called: its first words, not a drawn icon's ("Aa") or the value after them. */
export function rowName(row: HTMLElement | null | undefined): string | undefined {
	if (!row) return undefined
	const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
	for (let text = texts.nextNode(); text; text = texts.nextNode()) {
		const words = text.textContent?.trim()
		if (words && !text.parentElement?.closest('[aria-hidden="true"]')) return words
	}
	return undefined
}

export function phoneSheet(options: PhoneSheetOptions | false): Attachment<HTMLElement> {
	return (content) => {
		if (!options || !onPhoneSheet()) return
		const room = content.closest<HTMLElement>('[data-bits-floating-content-wrapper]')
		if (!room) return
		const page = !options.back && content.dataset.phoneSheetSize === 'page'
		const kind = options.back ? 'sub' : page ? 'page' : ''
		content.setAttribute('data-phone-sheet', kind)
		room.setAttribute('data-phone-sheet-room', kind)

		const head = document.createElement('div')
		head.dataset.slot = 'phone-sheet-head'
		const title = document.createElement('span')
		title.dataset.slot = 'phone-sheet-title'
		title.setAttribute('aria-hidden', 'true')
		if (options.back || page) {
			const back = document.createElement('button')
			back.type = 'button'
			back.tabIndex = page ? 0 : -1
			if (page) back.dataset.phoneBack = ''
			back.dataset.slot = 'phone-sheet-back'
			back.setAttribute('aria-label', 'Back')
			back.innerHTML = svg
			back.addEventListener('click', (event) => {
				event.stopPropagation()
				if (options.back) options.back()
				else options.close()
			})
			head.append(back)
			// A submenu is as tall as the menu it slides over, so none of that shows above it.
			const under = page ? undefined : [...document.querySelectorAll<HTMLElement>('[data-phone-sheet][data-state="open"]')].filter((el) => el !== content).at(-1)
			if (under) content.style.minHeight = `${under.offsetHeight}px`
		}
		head.append(title)
		content.prepend(head)
		// The button's aria-controls is set once the content is on the page.
		const say = () => {
			title.textContent = options.title?.() || nameOf(content)
			head.toggleAttribute('data-titled', !!title.textContent)
		}
		say()
		const frame = requestAnimationFrame(say)

		// A browser's keyboard covers the page too, and only the visual viewport says so. (An app's
		// shell reports it: --parasol-keyboard-inset.)
		const vv = window.visualViewport
		const fit = () => {
			const covered = vv && vv.scale === 1 ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0
			room.style.setProperty('--phone-sheet-covered', `${Math.round(covered)}px`)
		}
		fit()
		vv?.addEventListener('resize', fit)
		vv?.addEventListener('scroll', fit)

		// The tap that opened it can end over a row, where the sheet now is, and its click would run
		// that row. Only a press that began in the sheet counts. (A key's click has no detail.)
		let pressed = false
		const press = (): void => void (pressed = true)
		const click = (event: MouseEvent) => {
			if (pressed || !event.detail) return
			event.preventDefault()
			event.stopPropagation()
		}
		content.addEventListener('pointerdown', press, true)
		content.addEventListener('click', click, true)

		// Rows pass under the head only once the sheet is scrolled; until then it is part of the sheet's glass.
		const scrolled = (): void => void head.toggleAttribute('data-over', content.scrollTop > 0)
		content.addEventListener('scroll', scrolled, { passive: true })

		let start: { x: number; y: number; at: number } | null = null
		let by = 0
		let dragging = false
		/** Whether a drag that starts here moves the sheet: nothing under the finger has room to scroll up, and it isn't a slider or a field. */
		const movable = (target: EventTarget | null) => {
			if (page || !(target instanceof Element)) return false
			if (target.closest('input, textarea, [role="slider"], [contenteditable="true"], [data-no-sheet-drag]')) return false
			for (let el: Element | null = target; el && content.contains(el); el = el.parentElement) if (el.scrollTop > 0) return false
			return true
		}
		const down = (event: TouchEvent) => {
			const t = event.touches[0]
			start = event.touches.length === 1 && t && movable(event.target) ? { x: t.clientX, y: t.clientY, at: event.timeStamp } : null
			by = 0
			dragging = false
		}
		const move = (event: TouchEvent): void => {
			const t = event.touches[0]
			if (!start || !t) return
			const dy = t.clientY - start.y
			if (!dragging) {
				if (Math.abs(dy) < 6 && Math.abs(t.clientX - start.x) < 6) return
				// Up scrolls the list, sideways is the row's own.
				if (dy <= 0 || Math.abs(t.clientX - start.x) > dy) return void (start = null)
				dragging = true
				content.style.transition = 'none'
			}
			if (event.cancelable) event.preventDefault()
			by = Math.max(0, dy)
			content.style.translate = `0 ${by}px`
		}
		const up = (event: TouchEvent) => {
			const from = start
			start = null
			if (!dragging || !from) return
			dragging = false
			// The row under the finger isn't pressed by a drag that ends on it.
			if (event.cancelable) event.preventDefault()
			const gone = event.type === 'touchend' && (by > content.offsetHeight * FAR || by / Math.max(1, event.timeStamp - from.at) > FLICK)
			content.style.transition = ''
			content.style.translate = ''
			if (gone) options.close()
		}
		content.addEventListener('touchstart', down, { passive: true })
		content.addEventListener('touchmove', move, { passive: false })
		content.addEventListener('touchend', up)
		content.addEventListener('touchcancel', up)

		return () => {
			cancelAnimationFrame(frame)
			vv?.removeEventListener('resize', fit)
			vv?.removeEventListener('scroll', fit)
			content.removeEventListener('scroll', scrolled)
			content.removeEventListener('pointerdown', press, true)
			content.removeEventListener('click', click, true)
			content.removeEventListener('touchstart', down)
			content.removeEventListener('touchmove', move)
			content.removeEventListener('touchend', up)
			content.removeEventListener('touchcancel', up)
			head.remove()
			content.removeAttribute('data-phone-sheet')
			room.removeAttribute('data-phone-sheet-room')
		}
	}
}
