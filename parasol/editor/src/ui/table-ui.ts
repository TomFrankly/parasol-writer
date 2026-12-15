/**
 * The table's row and column menus (TableMenu.svelte) for the page editor: an extension with only
 * UI, so the table extension itself imports no Svelte.
 */
import type { Extension } from '../core/extension';
import TableMenu from './TableMenu.svelte';

export const tableUI: Extension = { name: 'table-menu', requires: ['table'], ui: [TableMenu] };
