/** CRT Mode's settings, once: CrtSettings.svelte draws them as the app's rows, and GlassSettings.svelte as the terminal's. */
import { applyPreset, type CrtSettings } from './crt-settings.svelte'
import { FACES, faceOf } from './phosphoric/screen/faces'
import { type Board, BOARDS } from './phosphoric/screen/keys'
import { type Amount, PHOSPHORS, PRESETS, presetOf, SCENES } from './phosphoric/tube/knobs'

type Option = { value: string; label: string }
export type CrtSetting = { label: string; id: string; sub?: boolean } & (
	| { kind: 'choice'; value: string; shown: string; options: Option[]; set: (value: string) => void }
	| { kind: 'amount'; value: number; set: (value: number) => void }
	| { kind: 'toggle'; value: boolean; set: (value: boolean) => void }
)
export type CrtSection = { id: string; label: string; settings: CrtSetting[] }

const SIZES = [16, 18, 20, 22, 24, 28, 32]
const capital = (text: string) => text[0].toUpperCase() + text.slice(1)
const named = (values: readonly string[]): Option[] => values.map((value) => ({ value, label: capital(value) }))

export function crtSections(s: CrtSettings): CrtSection[] {
	const choice = (label: string, value: string, options: Option[], set: (value: string) => void, shown = options.find((o) => o.value === value)?.label ?? value): CrtSetting => ({ kind: 'choice', id: label.toLowerCase().replaceAll(' ', '-'), label, value, shown, options, set })
	const amount = (label: string, name: Amount, sub = false): CrtSetting => ({ kind: 'amount', id: name, label, sub, value: s[name], set: (value) => (s[name] = value) })
	const toggle = (label: string, name: 'rows' | 'ambiance' | 'controls' | 'keys'): CrtSetting => ({ kind: 'toggle', id: name, label, value: s[name], set: (value) => (s[name] = value) })
	const preset = presetOf(s) ?? 'Custom'
	return [
		{
			id: 'look',
			label: 'Look',
			settings: [
				choice('Preset', preset, Object.keys(PRESETS).map((value) => ({ value, label: value })), applyPreset, preset),
				choice('Phosphor', s.phosphor, named(PHOSPHORS), (v) => (s.phosphor = v as typeof s.phosphor)),
				choice('Reflection', s.scene, named(SCENES), (v) => (s.scene = v as typeof s.scene)),
				...(s.scene === 'none' ? [] : [amount('Reflection strength', 'mirror', true)]),
				toggle('Show monitor controls', 'controls'),
				toggle('Show function keys', 'keys'),
			],
		},
		{
			id: 'text',
			label: 'Text',
			settings: [
				choice('Font', faceOf(s.face, '').id, FACES.map((f) => ({ value: f.id, label: f.label })), (v) => (s.face = v)),
				choice('Font size', String(s.size), SIZES.map((n) => ({ value: String(n), label: String(n) })), (v) => (s.size = Number(v))),
				toggle('Scroll by line', 'rows'),
			],
		},
		{
			id: 'sound',
			label: 'Sound',
			settings: [
				choice('Keyboard', s.board, [{ value: 'off', label: 'Off' }, ...Object.entries(BOARDS).map(([value, { label }]) => ({ value, label }))], (v) => (s.board = v as Board | 'off')),
				...(s.board === 'off' ? [] : [amount('Key volume', 'volume', true)]),
				amount('Switch and buttons', 'clicks'),
				toggle('Ambiance', 'ambiance'),
				...(s.ambiance ? [amount('Light hum', 'lights', true), amount('Monitor hum', 'hum', true)] : []),
			],
		},
		{
			id: 'tube',
			label: 'Tube',
			settings: [amount('Brightness', 'bright'), amount('Glow', 'glow'), amount('Trail', 'trail'), amount('Scan lines', 'lines'), amount('Curve', 'curve'), amount('Lit background', 'lit'), amount('Room light', 'room')],
		},
		{ id: 'faults', label: 'Faults', settings: [amount('Snow', 'snow'), amount('Jitter', 'jitter'), amount('Flicker', 'flicker'), amount('Rolling band', 'roll')] },
	]
}
