<!-- PageShell with a page icon, for page-icon.svelte.test.ts. -->
<script lang="ts">
	import PageShell from './PageShell.svelte'
	import type { IconSource, IconValue } from '@parasolui/ui/icon-value'

	let { icon = $bindable(null), editable = true, sources, cover = null, page, focusOnMount }: { icon?: IconValue | string | null; editable?: boolean; sources?: IconSource[]; cover?: string | null; page?: string; focusOnMount?: boolean } = $props()
</script>

<PageShell {page} {focusOnMount} {cover} coverEditable={editable} icon={icon} onicon={editable ? (i) => (icon = i) : undefined} iconSources={sources} title="A page">
	{#snippet bar()}<span>bar</span>{/snippet}
</PageShell>
<p data-testid="icon-now">{icon ? JSON.stringify(icon) : 'none'}</p>
