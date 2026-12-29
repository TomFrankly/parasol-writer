/**
 * Settings' pages: the dialog's list (Settings.svelte), and the palette's "<Page> settings"
 * (settingsActions in App.svelte). Apart from Settings itself, which loads the first time it opens.
 */
import type { SettingsPage } from '@parasolui/ui/desktop'
import { WRITING_SECTION_PAGES } from '@parasolui/ui/writing'
import { canSync } from './lib/sync/sync.svelte'

const MODES = 'Writing Modes'
/** The phone app, and a private copy in a browser (docs/sync.md): the public site has no accounts. */
const ACCOUNT: SettingsPage = { id: 'account', label: 'Account', icon: 'lucide:circle-user', keywords: ['Sign In', 'Sign Out', 'Log in', 'Private copy', 'Cloudflare', 'Passkey', 'Sync', 'Sync Now', 'Devices', 'Download workspace'] }
export const SETTINGS_PAGES: SettingsPage[] = [
	{ id: 'general', label: 'General', icon: 'lucide:settings', keywords: ['Default folder', 'New notes', 'Subfolders', 'Show notes in sidebar', 'Folder tree', 'File tree', 'Files', 'Tooltips', 'Reduce motion', 'Animation', 'Import', 'Export', 'Download', 'Backup', 'Zip', 'Storage', 'Kept on this device'] },
	{ id: 'workspace', label: 'Workspace', icon: 'lucide:layers', keywords: ['Workspace type', 'Vault', 'Markdown Files', 'Notes', 'Block Tree', 'Icon', 'Avatar', 'Emoji', 'Name', 'Rename'] },
	{ id: 'backups', label: 'Backups', icon: 'lucide:hard-drive', keywords: ['Automatic backups', 'Backup folder', 'Back Up Now', 'Restore', 'Snapshots', 'Download Backup', 'Time Machine'] },
	...(canSync() ? [ACCOUNT] : []),
	{ id: 'sources', label: 'Sources', icon: 'lucide:images', keywords: ['Icons', 'Icon sets', 'Tabler', 'Iconify', 'Emoji', 'Lucide', 'Covers', 'Images', 'Photos', 'Custom set', 'Cleveland Museum of Art', 'Unsplash', 'Wikimedia Commons'] },
	{ id: 'appearance', label: 'Appearance', icon: 'lucide:palette', keywords: ['Theme', 'Dark mode', 'Light mode', 'Look', 'Layout'] },
	{ id: 'editor', label: 'Editor', icon: 'lucide:pen-line', keywords: ['Text width', 'Full width', 'Text size', 'Font size', 'Font', 'Typeface', 'Line spacing', 'Line height', 'Weight', 'Toolbar', 'Status bar', 'Indent guides', 'Paper Mode on new notes'] },
	{ id: 'spelling', label: 'Spelling', icon: 'lucide:spell-check', keywords: ['Spell check', 'Spelling', 'Dictionary', 'Language', 'English', 'Custom words', 'Ignore'] },
	{ id: 'plugins', label: 'Plugins', icon: 'lucide:plug', keywords: ['Extensions', 'Side pane', 'Tabs', 'Headings', 'Note Info', 'Edit History'] },
	{ id: 'about', label: 'About', icon: 'lucide:info', keywords: ['Version', 'GitHub', 'Source code', 'License', 'Open source', 'Third-party', 'Credits', 'Fonts', 'Packages'] },
	{ ...WRITING_SECTION_PAGES.focus, group: MODES },
	{ ...WRITING_SECTION_PAGES.hemingway, group: MODES },
	{ ...WRITING_SECTION_PAGES.paper, group: MODES },
	{ id: 'crt', label: 'CRT Mode', icon: 'lucide:monitor', group: MODES, keywords: ['Terminal', 'Phosphor', 'Phosphoric', 'Retro', 'Monitor', 'Preset', 'Reflection', 'Font', 'Font size', 'Key sounds', 'Keyboard', 'Function keys', 'Ambiance', 'Scan lines', 'Brightness', 'Glow', 'Curve'] },
	{ ...WRITING_SECTION_PAGES.teleprompter, group: MODES },
	{ id: 'plain', label: 'Plain Text Mode', icon: 'lucide:code', group: MODES, keywords: ['Markdown', 'Source', 'Full width', 'Line numbers', 'Minimap', 'Margins', 'Padding', 'Title', 'Code'] },
	{ id: 'timer', label: 'Writing Timer', icon: 'lucide:timer', group: MODES, keywords: ['Timer', 'Sounds', 'Status bar', 'Pause', 'Stop', 'Close', 'Reload'] },
]
