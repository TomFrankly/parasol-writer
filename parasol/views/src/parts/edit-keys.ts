/**
 * Which keys a value's editor keeps to itself while it's typed in. The view around it acts on keys
 * too (⌘A selects every value, Delete clears them, arrows move, a letter starts typing), so the
 * editor stops those from reaching it. An app's own shortcuts are another matter: a ⌘ / Ctrl key
 * the field doesn't use (⌘K for a command palette, say) goes on to the window, where the app's
 * `ActionRegistry.handleKey` hears it. The view's handlers skip a key let through this way
 * (`passedByEditor`), so it still acts on nothing while a value is edited.
 */

/** ⌘ / Ctrl keys a text field uses itself: select all, the clipboard, undo and redo, moving and deleting by word or line, and the editor's own Enter, Tab and Esc. */
const FIELD_KEYS = new Set([
	'a',
	'c',
	'v',
	'x',
	'z',
	'y',
	'enter',
	'escape',
	'tab',
	'backspace',
	'delete',
	'arrowleft',
	'arrowright',
	'arrowup',
	'arrowdown',
	'home',
	'end',
	'pageup',
	'pagedown',
])

const passed = new WeakSet<Event>()

/**
 * Called by an editor for every key pressed in it, after it has acted on the key. A key the editor
 * (or the rich field's own keymap, which prevents its default) used, or one the view would act on,
 * goes no further; a ⌘ / Ctrl key the field doesn't use goes on to the app, marked so the view
 * leaves it alone. Returns whether it went on.
 */
export function keepEditorKey(e: KeyboardEvent): boolean {
	const mod = e.metaKey || e.ctrlKey
	if (mod && !e.defaultPrevented && !e.isComposing && !FIELD_KEYS.has(e.key.toLowerCase()) && !['Meta', 'Control', 'Alt', 'Shift'].includes(e.key)) {
		passed.add(e)
		return true
	}
	e.stopPropagation()
	return false
}

/** Whether a value's editor let this key through for the app: the view acts on nothing for it. */
export function passedByEditor(e: Event): boolean {
	return passed.has(e)
}
