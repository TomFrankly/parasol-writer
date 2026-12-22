/**
 * In development, says when a source ignores a property setting a view sent it (`updateField`): the
 * control would otherwise snap back with nothing to say why. view-model's `asViewed` puts it around
 * every view's `updateField`, in development only, so a build has none of it.
 */
import { untrack } from 'svelte'
import type { DataSource, Field } from './core/model'
import { settingText } from './sources/field-settings'

/** How long a source has to show a change, ms: one that stores it first shows it only once it's stored. */
export const SOURCE_HAS = 5000

/** What sends each setting, in the controls' own words. */
const SENT_BY: Partial<Record<keyof Field, string>> = {
	coverHeight: 'the page cover (Cover height for all pages, Lock aspect ratio, Collapse cover, or dragging its bottom edge)',
	name: 'renaming the property',
	type: 'Edit property › Type',
	kind: 'Edit property › Type',
	description: 'Edit property › Description',
	options: 'an option’s menu (Edit property › Options, or a group’s heading)',
	optionGroups: 'Edit property › Options',
	optionSort: 'Edit property › Sort',
	defaultOption: 'Edit property › Options › Make default',
	numberFormat: 'Edit property › Number format',
	decimals: 'Edit property › Decimal places',
	unit: 'Edit property › Unit',
	unitAt: 'Edit property › Unit',
	dateFormat: 'Edit property › Date format',
	timeFormat: 'Edit property › Time format',
	refKinds: 'Edit property › Related to',
	many: 'Edit property › Limit',
}

/** The settings already said for a source, `field.setting`: each is said once, however many views show it. */
const said = new WeakMap<DataSource, Set<string>>()

/** The source's `updateField`, watched: each setting still at its old value once the source has had its time is said in the console. */
export function warnDropped(source: DataSource): NonNullable<DataSource['updateField']> {
	/** The latest change sent for each setting: an earlier one it replaced isn't judged by what came of the later. */
	const latest = new Map<string, object>()
	const read = (id: string) => untrack(() => source.fields.find((f) => f.id === id)) as Record<string, unknown> | undefined
	return (id, patch) => {
		const before = read(id)
		/** Each setting the change would alter, and what it was. */
		const waiting = new Map<string, string>()
		for (const [k, v] of Object.entries(patch)) {
			const was = settingText(before?.[k])
			if (settingText(v) !== was) waiting.set(k, was)
		}
		const call = {}
		for (const k of Object.keys(patch)) latest.set(`${id}.${k}`, call)
		const answer: unknown = source.updateField!(id, patch)
		/** Any new value counts: the source's own version of it, or one it takes back later. */
		const look = () => {
			const now = read(id)
			if (!now) waiting.clear()
			else for (const [k, was] of waiting) if (settingText(now[k]) !== was) waiting.delete(k)
		}
		look()
		if (!waiting.size) return
		const stop = source.subscribe?.(look)
		const done = () => {
			look()
			stop?.()
			for (const k of waiting.keys()) if (latest.get(`${id}.${k}`) === call) say(source, id, k as keyof Field)
		}
		// A source that hands back its save's promise gets its time from when that settles; a save that failed says so itself.
		Promise.resolve(answer).then(
			() => setTimeout(done, SOURCE_HAS),
			(e) => {
				stop?.()
				throw e
			},
		)
	}
}

function say(source: DataSource, id: string, setting: keyof Field) {
	const once = said.get(source) ?? new Set()
	said.set(source, once)
	if (once.has(`${id}.${setting}`)) return
	once.add(`${id}.${setting}`)
	const off = setting === 'coverHeight' ? 'can.coverHeight = false' : 'can.editFields = false'
	console.warn(
		`[@parasolui/views] The source ignored a change to the property "${id}": its ${setting} is still what it was, so the change is lost. It came from ${SENT_BY[setting] ?? 'Edit property'}. Either keep it in the source's updateField (a class that extends MemorySource passes on what it doesn't handle: super.updateField(id, patch)), or set the source's ${off} so views don't offer it.`,
	)
}
