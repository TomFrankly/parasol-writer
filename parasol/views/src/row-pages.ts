/**
 * A row's own page (ItemPage, with its cover, icon and property parts) and its Quick Look
 * dialog (ItemDialog). Its own chunk (`rowPages` in host-later.ts): a view loads it once it is
 * drawn and the browser is idle, or when a row first opens.
 */
export { default as ItemPage } from './page/ItemPage.svelte'
export { default as ItemDialog } from './ItemDialog.svelte'
