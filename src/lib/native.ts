/**
 * The phone app: the same web app inside a native shell (Capacitor; see docs/mobile-app.md).
 * In a browser none of this runs.
 */
import { setKeyboardInset, setKeyboardToolbarHost, type KeyboardTool } from '@parasolui/editor/keyboard'
import { canRecordHere, recordHere } from './editor/audio-embeds.svelte'

type Shell = { isNativePlatform?: () => boolean }

/** Whether this is the phone app, not a browser tab or the installed web app. */
export const isNativeApp = () => (globalThis as { Capacitor?: Shell }).Capacitor?.isNativePlatform?.() === true

/**
 * The shell's keyboard covers the web view without resizing it, and says how tall it is. The app
 * ends at its top edge (`--pw-keyboard`, app.css), the editor's bar sits on it, and the caret is
 * brought back into view.
 */
function followKeyboard() {
	const set = (px: number) => {
		document.documentElement.style.setProperty('--pw-keyboard', `${px}px`)
		document.documentElement.toggleAttribute('data-keyboard', px > 0)
		setKeyboardInset(px)
	}
	const reveal = () => {
		const node = getSelection()?.focusNode
		const el = node instanceof Element ? node : node?.parentElement
		if (el?.closest('.ProseMirror, input, textarea')) el.scrollIntoView({ block: 'nearest' })
	}
	window.addEventListener('keyboardWillShow', (e) => {
		set((e as Event & { keyboardHeight?: number }).keyboardHeight ?? 0)
		requestAnimationFrame(reveal)
	})
	window.addEventListener('keyboardDidShow', reveal)
	window.addEventListener('keyboardWillHide', () => set(0))
}

type ToolbarPlugin = {
	update(options: { tools: KeyboardTool[] }): Promise<void>
	setAppearance(options: { dark: boolean }): Promise<void>
	hide(): Promise<void>
	addListener(event: 'tool', listener: (pressed: { id: string }) => void): Promise<unknown>
}

/**
 * The editor's tools are drawn by the shell, as a native bar on the keyboard (KeyboardToolbarPlugin,
 * ios/App/App/CapacitorView.swift): the editor says which tools there are, and runs the one pressed.
 */
async function nativeToolbar() {
	const { registerPlugin } = await import('@capacitor/core')
	const bar = registerPlugin<ToolbarPlugin>('KeyboardToolbar')
	// The keyboard, the bar and its menus are light or dark as the app's theme is, not as the phone is.
	const root = document.documentElement
	const appearance = (): void => {
		void bar.setAppearance({ dark: root.classList.contains('dark-mode') || root.classList.contains('dark') })
	}
	new MutationObserver(appearance).observe(root, { attributes: true, attributeFilter: ['class'] })
	appearance()
	let run: (id: string) => void = () => {}
	await bar.addListener('tool', ({ id }) => run(id))
	setKeyboardToolbarHost({
		show(tools, press) {
			// The app's own tool, after Image: record into the note (lib/recorder).
			const at = Math.max(tools.findIndex((t) => t.id === 'image'), tools.findIndex((t) => t.id === 'add')) + 1
			const all = at > 0 && canRecordHere() ? [...tools.slice(0, at), { id: 'record', label: 'Record audio' }, ...tools.slice(at)] : tools
			run = (id) => (id === 'record' ? void recordHere() : press(id))
			void bar.update({ tools: all })
		},
		hide() {
			run = () => {}
			void bar.hide()
		},
	})
}

/** Set up the shell: where the app ends for the keyboard, and the bar of tools on it. */
export async function startNativeApp() {
	if (!isNativeApp()) return
	followKeyboard()
	try {
		await nativeToolbar()
	} catch (e) {
		console.warn('The keyboard toolbar could not be set up', e)
	}
}
