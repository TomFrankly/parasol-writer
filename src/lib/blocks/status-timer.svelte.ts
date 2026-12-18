import type { makeTimer } from '../../plugins/timer/timer'

type Timer = ReturnType<typeof makeTimer>

let timer = $state.raw<Timer | undefined>(undefined)

/** The writing timer for a note's status bar, when the Timer plugin is on and set to show there. The app sets it; a row's page reads it. */
export const statusTimer = {
	get current() {
		return timer
	},
	set current(t: Timer | undefined) {
		timer = t
	},
}
