/**
 * Puts text on the clipboard under several types at once, one of them the kit's own. Only a copy
 * event can carry a type of our own to a paste event, so a copy command whose event we fill goes
 * first; the browser may refuse it (no key or click just now).
 */
export function copyParts(parts: Record<string, string>): boolean {
	if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false
	let filled = false
	const fill = (e: ClipboardEvent) => {
		if (!e.clipboardData) return
		// Ours alone: an editor's own copy handling would write its selection over it.
		e.stopImmediatePropagation()
		e.preventDefault()
		for (const [type, text] of Object.entries(parts)) e.clipboardData.setData(type, text)
		filled = true
	}
	document.addEventListener('copy', fill, true)
	try {
		return document.execCommand('copy') && filled
	} catch {
		return false
	} finally {
		document.removeEventListener('copy', fill, true)
	}
}
