/**
 * A note about to be drawn in Paper Mode: its desk picture loaded and decoded first, so the pane
 * changes over to it with its picture in the same frame (PaperDesk shows a decoded picture at once).
 * A picture that takes longer than `wait` isn't waited for: the note shows, and the picture fades
 * in when it arrives.
 */
import { paperBackground, preloadPaper } from '@parasolui/ui/paper'
import { pageDesk, writingModes } from '@parasolui/ui/writing'

/** The longest a note switch waits for its desk picture, ms. */
export const DESK_WAIT = 500

export function deskReady(id: string, wait = DESK_WAIT): Promise<void> {
	if (!writingModes.on(id, 'paper')) return Promise.resolve()
	const picture = paperBackground(pageDesk.desk(id).image)
	if (!picture) return Promise.resolve()
	let timer: ReturnType<typeof setTimeout> | undefined
	const late = new Promise<void>((resolve) => (timer = setTimeout(resolve, wait)))
	const loaded = preloadPaper(picture).then(
		() => {},
		() => {},
	)
	return Promise.race([loaded, late]).finally(() => clearTimeout(timer))
}
