import { writingSetting } from '@parasolui/ui/writing'

const KEY = 'pw:text-width-default'

/**
 * Writer's text width starts at Standard (700 px, about Notion's), not the kit's page width (528).
 * Set once, the first time this browser runs Writer: a width picked later, Default included, stays.
 */
export function startTextWidth() {
	try {
		if (localStorage.getItem(KEY)) return
		localStorage.setItem(KEY, '1')
	} catch {
		return
	}
	if (writingSetting.text.width === null) writingSetting.text.width = 700
}
