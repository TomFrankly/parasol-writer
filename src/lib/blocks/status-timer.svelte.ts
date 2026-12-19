import type { makeTimer } from '../../plugins/timer/timer'

type Timer = ReturnType<typeof makeTimer>

let timer = $state.raw<Timer | undefined>(undefined)
let menu = $state.raw<Timer | undefined>(undefined)
let phone = $state(false)

/** The writing timer for a note's status bar, when the Timer plugin is on and set to show there. The app sets it; a row's page reads it. */
export const statusTimer = {
	get current() {
		return timer
	},
	set current(t: Timer | undefined) {
		timer = t
	},
	/** The timer for a note's three-dot menu, on a phone: the Timer plugin's, whenever it is on. */
	get menu() {
		return menu
	},
	set menu(t: Timer | undefined) {
		menu = t
	},
	/** A phone's layout: a note has no status bar (its counts are in Note Info, its timer in the three-dot menu). */
	get phone() {
		return phone
	},
	set phone(on: boolean) {
		phone = on
	},
}
