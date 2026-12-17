import type { Plugin } from '../../lib/plugins/plugin.svelte'
import CodeSettings from './CodeSettings.svelte'

/**
 * Code Files: a code or text file in the folder (`.ts`, `.py`, `.json`, `.yaml`, …) opens in an
 * editor with its language's colors instead of as a read-only preview, and saves as you type. Off,
 * those files show as any other attachment does.
 */
export const codeFiles: Plugin = {
	id: 'code',
	name: 'Code Files',
	description: 'Edit code and text files in the folder, with syntax highlighting.',
	icon: 'lucide:file-code',
	settings: CodeSettings,
}
