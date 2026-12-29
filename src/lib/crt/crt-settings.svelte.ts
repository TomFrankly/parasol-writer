/**
 * CRT Mode's settings and the pages it's on for, both kept in this browser. The settings are one set
 * for the app, as Paper Mode's are, and nothing reads them while the mode is off.
 */
import { persisted } from '@parasolui/ui/persisted'
import { setPaper, writingModes } from '@parasolui/ui/writing'
import { APP_KEY } from '../../theme-options'
import type { Board } from './phosphoric/screen/keys'
import { DEFAULTS, type Knobs, PHOSPHORS, PRESETS } from './phosphoric/tube/knobs'

export type CrtSettings = Knobs & {
	/** A FACES id. */
	face: string
	/** The text's size, in pixels. */
	size: number
	/** The page scrolls by whole lines, as a terminal does. */
	rows: boolean
	/** The keyboard heard while typing. */
	board: Board | 'off'
	/** The room and the monitor hum. */
	ambiance: boolean
	/** The strip under the glass with the knobs and the power switch. */
	controls: boolean
	/** The row of function keys at the foot of the glass. */
	keys: boolean
}

export const CRT_DEFAULTS: CrtSettings = { ...DEFAULTS, face: 'vt323', size: 24, rows: true, board: 'off', ambiance: false, controls: true, keys: true }

export const crtSettings = persisted<CrtSettings>(`${APP_KEY}:crt`, { ...CRT_DEFAULTS }, { store: 'changes', sync: true })

const pages = persisted<Record<string, true>>(`${APP_KEY}:crt-pages`, {}, { sync: true })

export const crtMode = {
	on: (id: string | null | undefined): boolean => !!id && pages.current[id] === true,
	/** CRT Mode and Paper Mode take turns: turning one on turns the other off (App's setMode does it for Paper). */
	set(id: string, on: boolean) {
		if (on) {
			if (writingModes.on(id, 'paper')) void setPaper(id, false)
			pages.current[id] = true
		} else delete pages.current[id]
	},
	/** Files were renamed or moved, which changes their ids. */
	moved(move: (id: string) => string | null | undefined) {
		for (const id of Object.keys(pages.current)) {
			const to = move(id)
			if (!to || to === id) continue
			delete pages.current[id]
			pages.current[to] = true
		}
	},
}

export function applyPreset(name: string) {
	Object.assign(crtSettings.current, PRESETS[name])
}
export function nextPhosphor() {
	const s = crtSettings.current
	s.phosphor = PHOSPHORS[(PHOSPHORS.indexOf(s.phosphor) + 1) % PHOSPHORS.length]
}
/** The keyboard key sounds come back with, once turned off. */
let board: Board = 'buckling'
export function toggleKeySounds() {
	const s = crtSettings.current
	if (s.board === 'off') s.board = board
	else {
		board = s.board
		s.board = 'off'
	}
}

/** What a function key does. One with no label works, but isn't in the row. */
export type CrtKey = { key: string; label?: string; run: () => void }
/** What the app does for the keys (App.svelte sets it). F8 to F10 are CRT Mode's own. */
export const crtApp: { keys: () => CrtKey[] } = { keys: () => [] }
