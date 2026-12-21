/**
 * The command palette on its own, so the app can load it the first time it opens (App.svelte) rather
 * than with the first screen. The kit exports it only from `@parasolui/ui/desktop`, whose other parts
 * the app needs at once: importing this file instead keeps the palette in a file of its own.
 */
export { CommandPalette } from '@parasolui/ui/desktop'
