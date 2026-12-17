/**
 * Syntax themes: code's colors, chosen apart from the app theme (Settings › Appearance › Syntax
 * theme). Each comes as a light and a dark pair, so switching the app between a light and a dark
 * theme keeps code readable; "Match App Theme" (the default) keeps each kit theme's own colors.
 *
 * A theme sets the kit's six syntax tokens (`--parasol-code-syntax-*`: what code blocks, Plain Text
 * Mode and code files draw with) and four more Writer reads for code files and code blocks (type,
 * variable, operator, tag). Each value is `light-dark(…)`, set on <html>: the kit sets <html>'s
 * color-scheme with the theme, so the browser picks the pair's half with no script.
 *
 * The colors are those of each palette's published themes (credits in THIRD-PARTY-NOTICES.md).
 *
 * palette-data: published syntax palettes, each a fixed set of colors shown as they are.
 */

export const SYNTAX_SLOTS = ['keyword', 'string', 'number', 'comment', 'title', 'attr', 'type', 'variable', 'operator', 'tag'] as const
export type SyntaxSlot = (typeof SYNTAX_SLOTS)[number]
export type SyntaxColors = Record<SyntaxSlot, string>
export type SyntaxTheme = { id: string; label: string; light: SyntaxColors; dark: SyntaxColors }

/** The setting's value for each kit theme's own colors. */
export const MATCH_THEME = 'theme'

export const SYNTAX_THEMES: SyntaxTheme[] = [
	{
		id: 'github',
		label: 'GitHub',
		light: { keyword: '#cf222e', string: '#0a3069', number: '#0550ae', comment: '#6e7781', title: '#8250df', attr: '#0550ae', type: '#953800', variable: '#953800', operator: '#cf222e', tag: '#116329' },
		dark: { keyword: '#ff7b72', string: '#a5d6ff', number: '#79c0ff', comment: '#8b949e', title: '#d2a8ff', attr: '#79c0ff', type: '#ffa657', variable: '#ffa657', operator: '#ff7b72', tag: '#7ee787' },
	},
	{
		id: 'one',
		label: 'One',
		light: { keyword: '#a626a4', string: '#50a14f', number: '#986801', comment: '#a0a1a7', title: '#4078f2', attr: '#986801', type: '#c18401', variable: '#e45649', operator: '#0184bc', tag: '#e45649' },
		dark: { keyword: '#c678dd', string: '#98c379', number: '#d19a66', comment: '#7f848e', title: '#61afef', attr: '#d19a66', type: '#e5c07b', variable: '#e06c75', operator: '#56b6c2', tag: '#e06c75' },
	},
	{
		id: 'dracula',
		label: 'Dracula',
		light: { keyword: '#a3144d', string: '#846e15', number: '#644ac9', comment: '#635d97', title: '#14710a', attr: '#14710a', type: '#036a96', variable: '#a34d14', operator: '#a3144d', tag: '#a3144d' },
		dark: { keyword: '#ff79c6', string: '#f1fa8c', number: '#bd93f9', comment: '#6272a4', title: '#50fa7b', attr: '#50fa7b', type: '#8be9fd', variable: '#ffb86c', operator: '#ff79c6', tag: '#ff79c6' },
	},
	{
		id: 'solarized',
		label: 'Solarized',
		light: { keyword: '#859900', string: '#2aa198', number: '#d33682', comment: '#93a1a1', title: '#268bd2', attr: '#b58900', type: '#b58900', variable: '#cb4b16', operator: '#859900', tag: '#268bd2' },
		dark: { keyword: '#859900', string: '#2aa198', number: '#d33682', comment: '#586e75', title: '#268bd2', attr: '#b58900', type: '#b58900', variable: '#cb4b16', operator: '#859900', tag: '#268bd2' },
	},
	{
		id: 'catppuccin',
		label: 'Catppuccin',
		light: { keyword: '#8839ef', string: '#40a02b', number: '#fe640b', comment: '#7c7f93', title: '#1e66f5', attr: '#df8e1d', type: '#df8e1d', variable: '#e64553', operator: '#04a5e5', tag: '#1e66f5' },
		dark: { keyword: '#cba6f7', string: '#a6e3a1', number: '#fab387', comment: '#9399b2', title: '#89b4fa', attr: '#f9e2af', type: '#f9e2af', variable: '#eba0ac', operator: '#89dceb', tag: '#89b4fa' },
	},
	{
		id: 'gruvbox',
		label: 'Gruvbox',
		light: { keyword: '#9d0006', string: '#79740e', number: '#8f3f71', comment: '#928374', title: '#b57614', attr: '#427b58', type: '#b57614', variable: '#076678', operator: '#af3a03', tag: '#427b58' },
		dark: { keyword: '#fb4934', string: '#b8bb26', number: '#d3869b', comment: '#928374', title: '#fabd2f', attr: '#8ec07c', type: '#fabd2f', variable: '#83a598', operator: '#fe8019', tag: '#8ec07c' },
	},
	{
		id: 'tokyo-night',
		label: 'Tokyo Night',
		light: { keyword: '#9854f1', string: '#587539', number: '#b15c00', comment: '#848cb5', title: '#2e7de9', attr: '#387068', type: '#007197', variable: '#3760bf', operator: '#006a83', tag: '#f52a65' },
		dark: { keyword: '#bb9af7', string: '#9ece6a', number: '#ff9e64', comment: '#565f89', title: '#7aa2f7', attr: '#73daca', type: '#2ac3de', variable: '#c0caf5', operator: '#89ddff', tag: '#f7768e' },
	},
	{
		id: 'rose-pine',
		label: 'Rosé Pine',
		light: { keyword: '#286983', string: '#ea9d34', number: '#ea9d34', comment: '#9893a5', title: '#d7827e', attr: '#907aa9', type: '#56949f', variable: '#575279', operator: '#797593', tag: '#56949f' },
		dark: { keyword: '#31748f', string: '#f6c177', number: '#f6c177', comment: '#6e6a86', title: '#ebbcba', attr: '#c4a7e7', type: '#9ccfd8', variable: '#e0def4', operator: '#908caa', tag: '#9ccfd8' },
	},
]

/** The kit's six tokens a theme always has; the other four fall back to one of them (in CSS). */
const KIT_SLOTS: readonly SyntaxSlot[] = ['keyword', 'string', 'number', 'comment', 'title', 'attr']
export const syntaxVar = (slot: SyntaxSlot) => `--parasol-code-syntax-${slot}`

/** Puts a syntax theme on <html> (or takes it off, for Match App Theme). */
export function applySyntaxTheme(id: string, root: HTMLElement = document.documentElement): void {
	const theme = SYNTAX_THEMES.find((t) => t.id === id)
	for (const slot of SYNTAX_SLOTS) {
		if (theme) root.style.setProperty(syntaxVar(slot), `light-dark(${theme.light[slot]}, ${theme.dark[slot]})`)
		else root.style.removeProperty(syntaxVar(slot))
	}
	root.toggleAttribute('data-pw-syntax', !!theme)
}

export { KIT_SLOTS }
