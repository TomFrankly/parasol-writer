/**
 * A page's three-dot menu on a phone: iOS's own card (ios/App/App/PhoneCards.swift), with the same
 * rows the web menu has. A page's bar binds its DropdownMenu to `pageMenu(…).open`; in a browser,
 * and in a wide window, that is just the menu's own open state.
 */
import { TOC_PLACEMENTS, tocSetting } from '@parasolui/ui/table-of-contents'
import { FONT_SIZES, TEXT_WIDTHS, editorFont, editorFonts, formatDuration, pageDesk, pageText, textWidthLabel, writingSetting, type PageTextStore, type PaperTone, type TextWidth } from '@parasolui/ui/writing'
import { isNativeApp } from '../native'
import { statusTimer } from '../blocks/status-timer.svelte'
import { menuOnCard, type MenuRow } from './native-cards'

/** The writing modes' rows for a page. The app sets it (it owns the modes); each page's menu reads it. */
export const modeRows: { of: (id: string) => MenuRow[] } = { of: () => [] }

export function pageMenu(title: () => string, rows: () => MenuRow[]) {
	let open = $state(false)
	return {
		get open() {
			return open
		},
		set open(on: boolean) {
			if (on && statusTimer.phone && isNativeApp()) void show()
			else open = on
		},
	}
	async function show() {
		// Typing stops here: the card takes the keyboard's place.
		if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
		const heard: { update?: (rows: MenuRow[]) => void } = {}
		// The rows follow the page while the card is up: Paper Mode's options come with it, the timer counts.
		const stop = $effect.root(() => {
			$effect(() => {
				const now = rows()
				heard.update?.(now)
			})
		})
		try {
			await menuOnCard(title(), rows, (update) => (heard.update = update))
		} finally {
			stop()
		}
	}
}

/** One choice of a few: a row that opens onto them, each with a check when it is the one. Picking stays, to try another. */
function choices(row: MenuRow, all: { id: string; label: string; value?: string; font?: string; group?: string }[], now: string, pick: (id: string) => void): MenuRow {
	return { ...row, items: all.map((c) => ({ ...c, id: `${row.id}:${c.id}`, pressed: c.id === now, stays: true, run: () => pick(c.id) })) }
}

const DEFAULT = 'default-setting'
const widthKey = (w: TextWidth) => (w === null ? 'page' : String(w))
const sizeName = (size: number) => FONT_SIZES.find((s) => s.value === size)?.label ?? `${size} px`
const fontName = (font: string) => (font === 'default' ? 'UI font' : editorFont(font).label)

/** Font Size, Font Style and Text Width, as the kit's TextMenu has them. */
export function textRows(id: string, store: PageTextStore = pageText, appWidth = false): MenuRow[] {
	const own = store.of(id)
	const shown = store.text(id)
	const app = writingSetting.text
	const disabled = store.can?.(id) === false
	const width = appWidth ? app.width : shown.width
	return [
		choices(
			{ id: 'size', label: 'Font Size', icon: 'text-size', value: sizeName(shown.size), disabled },
			[{ id: DEFAULT, label: 'Default', value: sizeName(app.size), group: 'default' }, ...FONT_SIZES.map((s) => ({ id: String(s.value), label: s.label }))],
			own.size === undefined ? DEFAULT : String(own.size),
			(v) => store.set(id, { size: v === DEFAULT ? undefined : Number(v) }),
		),
		choices(
			{ id: 'font', label: 'Font Style', icon: 'text-font', value: fontName(shown.font), disabled },
			[{ id: DEFAULT, label: 'Default', value: fontName(app.font), group: 'default' }, ...editorFonts().map((f) => ({ id: f.id, label: fontName(f.id), font: f.stack }))],
			own.font === undefined ? DEFAULT : own.font,
			(v) => store.set(id, { font: v === DEFAULT ? undefined : v }),
		),
		choices(
			{ id: 'width', label: 'Text Width', icon: 'move-horizontal', value: textWidthLabel(width), disabled: disabled && !appWidth },
			[...(appWidth ? [] : [{ id: DEFAULT, label: 'Default', value: textWidthLabel(app.width), group: 'default' }]), ...TEXT_WIDTHS.filter((w) => w.value !== null).map((w) => ({ id: widthKey(w.value), label: w.label }))],
			appWidth ? widthKey(app.width) : own.width === undefined ? DEFAULT : widthKey(own.width),
			(v) => {
				const to = v === DEFAULT ? undefined : v === 'page' ? null : v === 'full' ? 'full' : Number(v)
				if (!appWidth) store.set(id, { width: to })
				else if (to !== undefined) app.width = to
			},
		),
	].map((row) => ({ ...row, group: 'text' }))
}

/** Paper Mode's color, and its background (the app's picture picker), under Paper Mode while it is on. */
export function paperRows(id: string, onbackground: () => void): MenuRow[] {
	const paper = writingSetting.paper
	const tones: { id: PaperTone; label: string }[] = [
		{ id: 'white', label: 'White' },
		{ id: 'sepia', label: 'Sepia' },
	]
	return [
		choices({ id: 'paper-tone', label: 'Paper Color', icon: 'palette', value: tones.find((t) => t.id === paper.tone)?.label }, tones, paper.tone, (v) => (paper.tone = v as PaperTone)),
		{ id: 'paper-background', label: 'Paper Background…', icon: 'image', value: pageDesk.of(id) ? undefined : 'Default', run: onbackground },
	]
}

/** The writing timer, as TimerMenu has it. */
export function timerRows(): MenuRow[] {
	const timer = statusTimer.menu
	if (!timer) return []
	const state = timer.state
	return [
		{ id: 'timer', label: state === 'running' ? 'Pause Timer' : state === 'paused' ? 'Resume Timer' : 'Start Timer', icon: state === 'running' ? 'pause' : 'timer', value: formatDuration(state === 'idle' ? timer.duration : timer.remaining), group: 'timer', stays: true, run: () => timer.toggle() },
		...(state === 'idle' ? [] : [{ id: 'timer-stop', label: 'Stop Timer', icon: 'square', group: 'timer', stays: true, run: () => timer.stop() }]),
	]
}

/** Bookmark, first in a note's card: a phone's bar has no button for it. */
export const bookmarkRow = (marked: boolean, run: () => void): MenuRow => ({ id: 'bookmark', label: marked ? 'Remove Bookmark' : 'Bookmark', icon: marked ? 'bookmark-x' : 'bookmark', group: 'bookmark', run })

export const contentsRow = (group: string): MenuRow =>
	choices({ id: 'toc', label: 'Table of contents', icon: 'list', value: TOC_PLACEMENTS.find((p) => p.value === tocSetting.placement)?.label, group }, TOC_PLACEMENTS.map((p) => ({ id: p.value, label: p.label })), tocSetting.placement, (v) => (tocSetting.placement = v as typeof tocSetting.placement))
