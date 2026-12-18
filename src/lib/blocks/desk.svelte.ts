/**
 * Paper Mode's desk for a Block Tree page, between the page and the app: the desk's right-click
 * menu (where, and for which page) and the page whose desk picture is being repositioned.
 */
export const pageDeskUi = $state<{ menu: { id: string; x: number; y: number } | null; edit: string | null }>({ menu: null, edit: null })
