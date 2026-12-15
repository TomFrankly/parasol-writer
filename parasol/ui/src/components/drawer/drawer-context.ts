import { getContext, setContext } from 'svelte'

/** Parasol UI: what Drawer.Root shares with its Content, so a drag past the close point closes it. */
export type DrawerRootState = { close: () => void }

const KEY = Symbol('parasol-drawer')

export function setDrawerRoot(state: DrawerRootState) {
	setContext(KEY, state)
}

/** The Drawer.Root this part sits in, if any. */
export function drawerRoot(): DrawerRootState | undefined {
	return getContext<DrawerRootState | undefined>(KEY)
}
