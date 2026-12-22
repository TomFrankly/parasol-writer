import type { PluginApp } from '../../lib/plugins/plugin.svelte'
import type { MenuRow } from '../../lib/phone/native-cards'
import { blockTree } from '../../lib/blocks/block-tree.svelte'
import type { PageVersion } from '../../lib/blocks/page-store'
import { showVersion } from '../../lib/blocks/shown-version.svelte'
import { versionTime } from '../../lib/history/version-name'

/** Page History on the phone's card: Save Snapshot, then the versions. A press shows one; a snapshot is swiped away. */
export default (_app: PluginApp) => {
	let versions = $state.raw<PageVersion[]>([])
	const page = $derived(blockTree.current)
	$effect(() => {
		const id = page
		void blockTree.versionsRev
		if (id) void blockTree.versions(id).then((v) => id === page && (versions = v))
	})
	return (): MenuRow[] => {
		const id = page
		if (!id) return []
		return [
			{ id: 'snapshot', label: 'Save Snapshot…', icon: 'camera', group: 'save', ask: { title: 'Save Snapshot', placeholder: 'Name (optional)', button: 'Save', run: (name) => void blockTree.snapshot(id, name) } },
			...versions.map((v) => ({
				id: `version:${v.at}`,
				label: v.label || versionTime(v.at),
				icon: v.label !== undefined ? 'camera' : 'clock',
				value: v.label ? versionTime(v.at) : undefined,
				group: 'versions',
				run: (): void => void showVersion(id, v),
				...(v.label !== undefined && { remove: { label: 'Delete', run: (): void => void blockTree.dropVersion(id, v.at) } }),
			})),
		]
	}
}
