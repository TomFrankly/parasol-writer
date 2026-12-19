/**
 * The writing timer: the kit's, noting the open note as a session starts, so
 * each note keeps its own log of sessions (in this browser).
 */
import { createPageTimer, localSessionLog, type WritingTimer } from '@parasolui/ui/writing'
import { persisted } from '@parasolui/ui/persisted'

export const sessionLog = localSessionLog('parasol-writer:writing-sessions')

/** The app's one timer. `done` is told when a session runs to zero. */
export function makeTimer(openPage: () => string | null, done: () => void): WritingTimer {
	return createPageTimer({
		storageKey: 'parasol-writer:writing-timer',
		// Each browser tab has its own timer: a second tab isn't asked to pick up the first's session.
		perTab: true,
		log: sessionLog,
		openPage,
		done,
		// Sounds only play where the files are (public/sounds); a missing one plays nothing.
		sounds: { start: '/sounds/timer-start.mp3', end: '/sounds/timer-end.mp3' },
		// Read once, as the timer comes back after a reload (Settings › Writing Timer › When the app closes).
		onReload: timerSetting.current.onReload,
	})
}

export type TimerSettings = {
	statusBar: boolean
	/** A session running when the app closed or reloaded: paused (to pick up), or stopped. */
	onReload: 'pause' | 'stop'
}

/** The timer's own settings (Settings › Writing Timer), kept in this browser. */
export const timerSetting = persisted<TimerSettings>('parasol-writer:timer-settings', { statusBar: true, onReload: 'pause' }, {
	valid: (v) => !!v && typeof v === 'object' && typeof (v as { statusBar?: unknown }).statusBar === 'boolean',
})
