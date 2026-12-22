<!-- An earlier version of a page, read-only, with Restore: the page as it is now is kept as a version first, so a restore can be taken back. -->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import * as Dialog from '@parasolui/ui/dialog'
	import PageEditor from '@parasolui/editor/page-editor'
	import { databaseBlocks } from '@parasolui/views/embed'
	import { blockTree } from '../../lib/blocks/block-tree.svelte'
	import { databaseHost } from '../../lib/blocks/db-host'
	import { pageAudioShown, rowEditors } from '../../lib/blocks/page-editing'
	import { shownVersion } from '../../lib/blocks/shown-version.svelte'
	import { versionName } from '../../lib/history/version-name'

	const shown = $derived(shownVersion.now)
	const close = (): void => void (shownVersion.now = null)
	async function restore() {
		if (!shown) return
		const { page, version } = shown
		close()
		// What was typed a moment ago goes into the version kept of the page as it is now.
		rowEditors.get(page)?.flush()
		await blockTree.restoreVersion(page, version.at)
	}
</script>

{#if shown}
	<Dialog.Root open onOpenChange={(o) => !o && close()}>
		<Dialog.Content look="surface" size="lg" class="pw-ph-dialog" data-testid="page-version-dialog">
			<Dialog.Header>
				<Dialog.Title>{shown.version.title || 'Untitled'}</Dialog.Title>
				<Dialog.Description>As it was: {versionName(shown.version)}</Dialog.Description>
			</Dialog.Header>
			<Dialog.Body>
				{#key shown.version.at}
					<PageEditor id="version:{shown.page}:{shown.version.at}" initialDoc={shown.doc} label="Version from {versionName(shown.version)}" readOnly footnotes toggleHeadings extensions={[databaseBlocks(databaseHost), ...pageAudioShown]} onchange={() => {}} />
				{/key}
			</Dialog.Body>
			<Dialog.Footer>
				<Button variant="outline" onclick={() => close()}>Close</Button>
				<Button onclick={() => void restore()} data-testid="page-version-restore">Restore</Button>
			</Dialog.Footer>
		</Dialog.Content>
	</Dialog.Root>
{/if}
