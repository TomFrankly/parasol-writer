/** What the Notion version uses in place of some of Writer's modules (vite.config.ts puts them in). */

/** Writer's module, and what is used in its place. */
export const SWAPS: Record<string, string> = {
	'src/lib/fs/sqlite-vault.ts': 'vault.ts',
	'src/settings-pages.ts': 'settings-pages.ts',
	'src/plugins/index.ts': 'plugins.ts',
	'src/panes/WorkspaceSwitcher.svelte': 'WorkspaceMenu.svelte',
	'src/lib/blocks/more-blocks.ts': 'more-blocks.ts',
	'src/lib/export/export.ts': 'export.ts',
	'src/lib/installed-app.ts': 'installed-app.ts',
	'src/lib/install-hint.ts': 'install-hint.ts',
	'src/lib/backup/backups.svelte.ts': 'backups.ts',
	'src/lib/spelling/speller.svelte.ts': 'speller.ts',
	'src/lib/spelling/spell-extension.ts': 'spell-extension.ts',
	'parasol/ui/src/offline.svelte.ts': 'offline.ts',
}
/** Swapped only where App.svelte asks for it. */
export const IN_APP: Record<string, string> = { 'parasol/ui/src/actions.ts': 'actions.ts' }
