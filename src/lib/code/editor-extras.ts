/**
 * Extras for Writer's CodeMirror editors (Plain Text Mode and code files): line numbers and a
 * minimap (./minimap), in the kit's colors. Only the editors import this, and only with `import()`,
 * so it rides in their chunk; the minimap is a chunk of its own, loaded the first time it is turned on.
 */
import { EditorView, lineNumbers } from '@codemirror/view'
import type { Extension } from '@codemirror/state'

/** The gutter on the page's own background, its numbers quiet, the caret's line a little stronger. */
const gutterTheme = EditorView.theme({
	'.cm-gutters': { backgroundColor: 'transparent', border: 'none', color: 'var(--subtle-foreground)', paddingInlineEnd: '12px' },
	'.cm-lineNumbers .cm-gutterElement': { padding: '0 4px 0 0', minWidth: '3ch', fontVariantNumeric: 'tabular-nums' },
	'&.cm-focused .cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--muted-foreground)' },
	'.cm-activeLineGutter': { backgroundColor: 'transparent' },
})

export type EditorExtras = { lineNumbers?: boolean; minimap?: boolean }

/** The extensions for these extras: none when both are off. */
export async function editorExtras(o: EditorExtras): Promise<Extension[]> {
	const out: Extension[] = []
	if (o.lineNumbers) out.push(lineNumbers(), gutterTheme)
	if (o.minimap) {
		const { minimap } = await import('./minimap')
		out.push(minimap)
	}
	return out
}
