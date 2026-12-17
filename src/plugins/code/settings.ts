/**
 * The Code Files plugin's settings (Settings › Plugins › Code Files), kept in this browser. Line
 * numbers, the minimap, margins and the title are Plain Text Mode's (Settings › Plain Text Mode), for every text file.
 */
import { persisted } from '@parasolui/ui/persisted'

export type CodeSettings = {
	wrap: boolean
	/** More extensions to open as code, as typed ("astro, gql"). */
	extra: string
}

export const codeSettings = persisted<CodeSettings>('parasol-writer:code-files', { wrap: true, extra: '' }, {
	valid: (v) => !!v && typeof v === 'object' && typeof (v as { wrap?: unknown }).wrap === 'boolean',
})
