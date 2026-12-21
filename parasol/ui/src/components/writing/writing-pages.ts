/**
 * The writing settings' pages and sections, apart from the component that draws them
 * (writing-settings.svelte), so an app's list of settings pages doesn't load the settings themselves.
 */
import type { SettingsPage } from '../../desktop/SettingsDialog.svelte'

/** Its page in an app's SettingsDialog. */
export const WRITING_SETTINGS_PAGE: SettingsPage = {
	id: 'writing',
	label: 'Writing',
	icon: 'lucide:pen-line',
	keywords: ['Text width', 'Full width', 'Text size', 'Font size', 'Font', 'Typeface', 'Line spacing', 'Line height', 'Weight', 'Toolbar', 'Status bar', 'Indent guides', 'Focus Mode', 'Full screen', 'Hemingway Mode', 'Backspace', 'Navigation', 'Dim', 'Typewriter', 'Paper Mode', 'Paper Color', 'Paper Background', 'Default Paper Background', 'Desk', 'Background', 'Painting', 'Width', 'Sepia', 'Motion', 'Intensity', 'Displacement', 'Noise scale', 'Vignette', 'Frame rate', 'Resolution', 'Teleprompter', 'Speed', 'Text size', 'Mirror', 'Reading line', 'Manual', 'Auto', 'Split by', 'Row', 'Block', 'Sentence', 'Smart', 'Text color', 'Color', 'Spacing', 'Dim'],
}

/** A part of the writing settings: one of WritingSettings' sections. */
export type WritingSection = 'text' | 'view' | 'new' | 'focus' | 'hemingway' | 'paper' | 'teleprompter'
export const WRITING_SECTIONS: WritingSection[] = ['text', 'view', 'focus', 'hemingway', 'paper', 'teleprompter']

/** A page for each mode, for an app that gives each its own (WritingSettings' `sections`). */
export const WRITING_SECTION_PAGES = {
	focus: { id: 'focus', label: 'Focus Mode', icon: 'lucide:focus', keywords: ['Full screen', 'Hemingway Mode', 'Properties', 'Distraction free'] },
	hemingway: { id: 'hemingway', label: 'Hemingway Mode', icon: 'lucide:feather', keywords: ['Backspace', 'Delete', 'Navigation', 'Dim', 'Typewriter scrolling'] },
	paper: { id: 'paper', label: 'Paper Mode', icon: 'lucide:file-text', keywords: ['Paper Color', 'Paper Background', 'Default Paper Background', 'Desk', 'Background', 'Painting', 'Sepia', 'Motion', 'Intensity', 'Displacement', 'Noise scale', 'Vignette', 'Frame rate', 'Resolution', 'Color Range', 'Hue', 'Range'] },
	teleprompter: { id: 'teleprompter', label: 'Teleprompter', icon: 'lucide:presentation', keywords: ['Speed', 'Text size', 'Mirror', 'Reading line', 'Manual', 'Auto', 'Split by', 'Sentence', 'Text color', 'Spacing', 'Dim'] },
} satisfies Record<string, SettingsPage>
