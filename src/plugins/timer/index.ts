import type { Plugin } from '../../lib/plugins/plugin.svelte'
import TimerTab from './TimerTab.svelte'
import TimerSettings from './TimerSettings.svelte'

export const writingTimer: Plugin = {
	id: 'timer',
	name: 'Writing Timer',
	description: 'A Pomodoro timer: in the side pane and the status bar, with a log of sessions for each note.',
	icon: 'lucide:timer',
	settings: TimerSettings,
	tabs: [{ id: 'timer', label: 'Writing Timer', icon: 'lucide:timer', component: TimerTab }],
	commands: (app) => [
		{
			id: 'timer.toggle',
			label: 'Start Timer',
			labelNow: () => (app.timer.state === 'running' ? 'Pause Timer' : app.timer.state === 'paused' ? 'Resume Timer' : 'Start Timer'),
			group: 'Writing Timer',
			icon: 'lucide:timer',
			aliases: ['pomodoro'],
			keys: ['Mod+Alt+T'],
			inFields: true,
			run: () => (app.timer.state === "running" ? app.timer.pause() : app.timer.state === "paused" ? app.timer.resume() : app.timer.start()),
		},
		{
			id: 'timer.stop',
			label: 'Stop Timer',
			group: 'Writing Timer',
			icon: 'lucide:square',
			enabled: () => app.timer.state !== 'idle',
			run: () => app.timer.stop(),
		},
	],
}
