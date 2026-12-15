/**
 * A stable hue for a name: the same name gets the same color everywhere, in the browser or in
 * Node (a script that writes options, a test). Gray and the near-grays are left out, so a name
 * never looks like "no color".
 *
 *   const options = names.map((name) => ({ id: name, label: name, hue: hueOf(name) }))
 */
import { HUES, type Hue } from '@parasolui/tokens/hues'

/** The hues a name can get: every hue but gray and the near-grays. */
export const TAG_HUES: Hue[] = HUES.filter((h) => h !== 'gray' && h !== 'slate' && h !== 'brown')

/** A hue for `name`, the same each time and in any case (`Todo` and `todo` match). */
export function hueOf(name: string): Hue {
	let h = 0
	for (const c of name.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0
	return TAG_HUES[h % TAG_HUES.length]
}
