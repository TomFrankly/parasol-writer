/** The earlier version of a page being looked at (PageVersionDialog.svelte), picked in Page History: the side pane's tab, or the phone's card. */
import { blockTree } from './block-tree.svelte'
import type { PageVersion } from './page-store'

export const shownVersion = $state<{ now: { page: string; version: PageVersion; doc: unknown } | null }>({ now: null })

export async function showVersion(page: string, version: PageVersion): Promise<void> {
	const doc = await blockTree.version(page, version.at)
	if (doc) shownVersion.now = { page, version, doc }
}
