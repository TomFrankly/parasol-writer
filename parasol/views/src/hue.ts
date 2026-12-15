/**
 * Hues for choices. `Choice.hue` is typed `Hue`, so code can't misspell one; data that isn't typed
 * (JSON, a file, an app's store) goes through `asHue`, and anything that slips through anyway
 * (an old file) draws gray through `choiceHue`.
 *
 *   const options = json.map((o) => ({ id: o.id, label: o.label, hue: asHue(o.hue) }))
 *   <Tag hue={choiceHue(option)} label={option.label} />
 */
import { HUES, type Hue } from '@parasolui/tokens/hues'

export const isHue = (h: unknown): h is Hue => typeof h === 'string' && (HUES as readonly string[]).includes(h)

/** `x` as a `Hue` when it is one of Parasol UI's hues, else undefined: for options read from untyped data. */
export const asHue = (x: unknown): Hue | undefined => (isHue(x) ? x : undefined)

/** An option's hue (or a hue name) as a `Hue` for a Tag or TagList, `fallback` (gray) when it isn't one. */
export function choiceHue(c: { hue?: string } | string | undefined | null, fallback: Hue = 'gray'): Hue {
	const h = typeof c === 'string' ? c : c?.hue
	return isHue(h) ? h : fallback
}
