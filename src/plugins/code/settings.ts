/** The Code Files plugin's settings (Settings › Plugins › Code Files), kept in this browser. */
import { persisted } from '@parasolui/ui/persisted'

export type CodeSettings = {
	wrap: boolean
	lineNumbers: boolean
	minimap: boolean
	/** More extensions to open as code, as typed ("astro, gql"). */
	extra: string
}

export const codeSettings = persisted<CodeSettings>('parasol-writer:code-files', { wrap: true, lineNumbers: true, minimap: false, extra: '' }, {
	valid: (v) => !!v && typeof v === 'object' && typeof (v as { wrap?: unknown }).wrap === 'boolean',
})
