/**
 * Plugins: each one adds tabs to the side pane (with an icon each), commands (in the command bar,
 * menus and keys, through the app's ActionRegistry) and a settings section on Settings › Plugins.
 * The app's own tabs (Headings, Note Info, the timer, Edit History) are plugins too, so a plugin
 * from outside gets nothing they don't.
 *
 *     export const wordGoal: Plugin = {
 *       id: 'word-goal', name: 'Word Goal', description: 'A word target for each note.', icon: 'lucide:target',
 *       tabs: [{ id: 'goal', label: 'Word Goal', icon: 'lucide:target', component: GoalTab }],
 *       commands: (app) => [{ id: 'goal.set', label: 'Set Word Goal…', run: () => … }],
 *       settings: GoalSettings,
 *     }
 *
 * Turning a plugin off (Settings › Plugins) takes its tabs and commands away at once; which are off
 * is kept in this browser.
 */
import type { Component } from 'svelte'
import type { Node } from 'prosemirror-model'
import type { Action, ActionRegistry } from '@parasolui/ui/actions'
import type { IconName } from '@parasolui/ui/icon'
import type { PageEditorHandle, SectionStep } from '@parasolui/editor'
import type { WritingTimer } from '@parasolui/ui/writing'
import { persisted } from '@parasolui/ui/persisted'
import type { Note, Workspace } from '../workspace/workspace.svelte'
import type { NoteSession } from '../editor/note-session.svelte'
import type { AppHistory } from '../history/app-history.svelte'
import type { MenuRow } from '../phone/native-cards'
import type { NoteTags } from '../workspace/note-tags.svelte'

/** What a plugin can read and do: the app's state, live. */
export type PluginApp = {
	readonly ws: Workspace
	/** The open note's entry in the workspace, or null. */
	readonly note: Note | null
	/** The open note's file and save state, or null. */
	readonly session: NoteSession | null
	/** The open note's page, edits included. */
	readonly page: Node | null
	/** The editor, while the rich page shows. */
	readonly editor: PageEditorHandle | null
	/** The heading the page is zoomed into (its path), or [] for the whole note. */
	section: SectionStep[]
	/** The writing timer. */
	readonly timer: WritingTimer
	/** The app's undo history and the open note's revisions. */
	readonly history: AppHistory
	/** The notes' tags: a note's tags, set as one undoable change. */
	readonly tags: NoteTags
	/** Shows the page (on a narrow window the side pane may cover it). */
	showPage(): void
	/** Compares one of the open note's versions (its file's name) with the note now, in the note's pane. */
	compare(name: string): void
	/** Runs one of the app's commands by id. */
	run(id: string): boolean
}

export type PluginTab = {
	/** Unique across plugins. */
	id: string
	label: string
	/** A shorter name for the phone's card, whose tabs share one line. */
	short?: string
	icon: IconName
	/** The tab's panel; or `load` it the first time the tab opens (its own chunk). */
	component?: Component<{ app: PluginApp }>
	load?: () => Promise<{ default: Component<{ app: PluginApp }> }>
	/**
	 * What the tab has on the phone app's card, which iOS draws: its rows, read again as they change.
	 * It's called where an effect can be made. `panel` opens the tab's own panel, for what a row
	 * can't do. Without one, the card has a row that opens the panel.
	 */
	card?: () => Promise<{ default: (app: PluginApp, panel: () => void) => () => MenuRow[] }>
	/** Said on the card when there are no rows. */
	empty?: string
}

export type Plugin = {
	/** Stable: which plugins are off is kept by id. */
	id: string
	name: string
	description: string
	icon: IconName
	/** Off until turned on. Default: on. */
	off?: boolean
	tabs?: PluginTab[]
	commands?: (app: PluginApp) => Action[]
	/** Its rows on Settings › Plugins, under its switch (shown while it's on). */
	settings?: Component<{ app: PluginApp }>
}

const OFF_KEY = 'parasol-writer:plugins'

export class PluginHost {
	/** Each plugin's switch, by id, where it differs from the plugin's own default. */
	private picked = persisted<Record<string, boolean>>(OFF_KEY, {}, {
		valid: (v) => !!v && typeof v === 'object' && Object.values(v).every((b) => typeof b === 'boolean'),
	})
	private registered = new Map<string, Action[]>()

	constructor(
		readonly plugins: readonly Plugin[],
		private registry: ActionRegistry,
		private app: PluginApp,
	) {
		const ids = new Set<string>()
		for (const p of plugins) {
			if (ids.has(p.id)) throw new Error(`Two plugins have the id “${p.id}”.`)
			ids.add(p.id)
			if (this.on(p.id)) this.register(p)
		}
	}

	on(id: string): boolean {
		const p = this.plugins.find((x) => x.id === id)
		if (!p) return false
		return this.picked.current[id] ?? !p.off
	}

	set(id: string, on: boolean) {
		const p = this.plugins.find((x) => x.id === id)
		if (!p || this.on(id) === on) return
		const next = { ...this.picked.current }
		if (on === !p.off) delete next[id]
		else next[id] = on
		this.picked.current = next
		if (on) this.register(p)
		else this.unregister(p)
	}

	/** Every tab of every plugin that's on, in the plugins' order. */
	get tabs(): PluginTab[] {
		return this.plugins.filter((p) => this.on(p.id)).flatMap((p) => p.tabs ?? [])
	}

	private register(p: Plugin) {
		const actions = p.commands?.(this.app) ?? []
		this.registry.register(...actions)
		this.registered.set(p.id, actions)
	}
	private unregister(p: Plugin) {
		const actions = this.registered.get(p.id)
		if (actions?.length) this.registry.unregister(...actions)
		this.registered.delete(p.id)
	}
}
