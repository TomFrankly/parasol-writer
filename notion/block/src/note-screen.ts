/** A note's own settings as the kit and CRT Mode keep them: lists in the browser's storage, by the note's key. */
import { pageDesk, pageText, pageTextValue, WRITING_PAGES_KEY, writingModes } from '@parasolui/ui/writing'
import { readPersisted } from '@parasolui/ui/persisted'
import { crtMode } from '../../../src/lib/crt/crt-settings.svelte'
import type { Screen } from './note-settings'

type Settings = { paper?: boolean; hemingway?: boolean; crt?: true; text?: ReturnType<typeof pageTextValue>; background?: { color: string; image: string | null } }
const MODES = ['paper', 'hemingway'] as const

function parse(json: string): Settings {
	let v: Record<string, unknown>
	try {
		v = JSON.parse(json) as Record<string, unknown>
	} catch {
		return {}
	}
	if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
	const out: Settings = {}
	for (const mode of MODES) if (typeof v[mode] === 'boolean') out[mode] = v[mode]
	if (v.crt === true) out.crt = true
	const text = pageTextValue(v.text)
	if (Object.keys(text).length) out.text = text
	const { color, image } = (v.background ?? {}) as { color?: unknown; image?: unknown }
	if (typeof color === 'string') out.background = { color, image: typeof image === 'string' ? image : null }
	return out
}
const write = (s: Settings) => (Object.keys(s).length ? JSON.stringify(s) : '')

export const noteSettings: Screen = {
	read() {
		// The kit says whether a mode is on, not whether the note itself says so: that's in storage.
		const modes = readPersisted<Record<string, Settings>>(WRITING_PAGES_KEY, {})
		const [texts, backgrounds] = [pageText.saved(), pageDesk.saved()]
		return (key) => write(parse(JSON.stringify({ ...modes[key], crt: crtMode.on(key), text: texts[key], background: backgrounds[key] })))
	},
	set(key, json) {
		const s = parse(json)
		// Its text goes with its modes.
		writingModes.forget(key)
		for (const mode of MODES) if (s[mode] !== undefined) writingModes.set(key, mode, s[mode])
		crtMode.set(key, !!s.crt)
		if (s.text) pageText.set(key, s.text)
		pageDesk.set(key, s.background ?? null)
	},
	tidy: (json) => write(parse(json)),
}
