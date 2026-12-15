/**
 * The command palette colors each command's icon tile by its group (CommandPalette's `hues`):
 * going somewhere one hue, acting on a note another, changing how the page shows a third, the
 * app's own commands a fourth. The palette draws them from the hue tokens
 * (`--parasol-hue-<hue>-text` on `--parasol-hue-<hue>-tint`).
 */
import type { Hue } from '@parasolui/tokens/hues'

const KINDS: Record<string, Hue> = {
	// Going somewhere
	Folders: 'blue',
	Tags: 'blue',
	Headings: 'blue',
	// Acting on a note
	Notes: 'green',
	Edit: 'green',
	// Changing how the page shows
	View: 'violet',
	Writing: 'violet',
	'Writing Timer': 'violet',
	// The app itself
	App: 'amber',
	Settings: 'amber',
	// Dev builds only
	Dev: 'pink',
}

/** A palette group's hue; a group not listed keeps the plain icon. */
export function paletteHue(group: string): Hue | undefined {
	return KINDS[group]
}
