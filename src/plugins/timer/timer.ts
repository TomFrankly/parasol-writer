/**
 * The writing timer (a Pomodoro timer): the kit's, noting the open note as a session starts, so
 * each note keeps its own log of sessions (in this browser).
 */
import { createPageTimer, localSessionLog, type WritingTimer } from '@parasolui/ui/writing'
import { persisted } from '@parasolui/ui/persisted'

export const sessionLog = localSessionLog('parasol-writer:writing-sessions')

/** The app's one timer. `done` is told when a session runs to zero. */
export function makeTimer(openPage: () => string | null, done: () => void): WritingTimer {
	return createPageTimer({
		storageKey: 'parasol-writer:writing-timer',
		log: sessionLog,
		openPage,
		done,
		// Sounds only play where the files are (public/sounds); a missing one plays nothing.
		sounds: { start: '/sounds/timer-start.mp3', end: '/sounds/timer-end.mp3' },
	})
}

/** The timer's own settings (Settings › Plugins), kept in this browser. */
export const timerSetting = persisted<{ statusBar: boolean }>('parasol-writer:timer-settings', { statusBar: true }, {
	valid: (v) => !!v && typeof v === 'object' && typeof (v as { statusBar?: unknown }).statusBar === 'boolean',
})
