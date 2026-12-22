/**
 * Parasol UI: what a dialog holding unsaved text (Root's `unsaved`) does about the ways out that
 * aren't the dialog's own: the browser's Back, and closing or reloading the tab.
 *
 * Back: while there's something unsaved, the page has one more history entry with the same address
 * and state, so Back lands on the page the dialog is on and the dialog asks. The entry goes when
 * the dialog closes or the text is as it was. As with a MasterDetail's entry, a page the app opened
 * meanwhile is left alone.
 */
import { untrack } from 'svelte'

const KEY = 'parasolUnsaved'
/** The dialogs with something unsaved, the top one last: only it asks. */
const guards: symbol[] = []

const held = () => window.history.state?.[KEY] === true
const push = () => window.history.pushState({ ...(window.history.state ?? {}), [KEY]: true }, '')

/** Call while a Root mounts. `unsaved`: it's open with something to lose. `ask`: asks whether to discard it. */
export function guardUnsaved(unsaved: () => boolean, ask: () => void) {
	// Again on typing, for an `unsaved` that reads the field itself and not the app's state.
	let typed = $state(0)
	const dirty = $derived(typed >= 0 && unsaved())
	$effect(() => {
		const again = () => typed++
		window.addEventListener('input', again)
		return () => window.removeEventListener('input', again)
	})
	$effect(() => {
		if (!dirty) return
		return untrack(() => {
			const id = Symbol()
			guards.push(id)
			if (!held()) push()
			const back = () => {
				if (held() || guards.at(-1) !== id) return
				push()
				ask()
			}
			const leave = (e: Event) => e.preventDefault()
			window.addEventListener('popstate', back)
			window.addEventListener('beforeunload', leave)
			return () => {
				window.removeEventListener('popstate', back)
				window.removeEventListener('beforeunload', leave)
				guards.splice(guards.indexOf(id), 1)
				if (!guards.length && held()) window.history.back()
			}
		})
	})
}
