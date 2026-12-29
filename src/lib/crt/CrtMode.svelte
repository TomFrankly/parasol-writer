<!--
  CRT Mode for the page in `host` (a PageShell somewhere inside it), in every type of workspace: put
  beside the page, it does nothing until the mode is on for `id`, and only then loads the monitor.
-->
<script lang="ts">
	import { crtMode } from './crt-settings.svelte'

	let { id, host }: { id: string | null | undefined; host: HTMLElement | undefined } = $props()
</script>

{#if host && crtMode.on(id)}
	{#await import('./Crt.svelte') then { default: Crt }}<Crt {host} onoff={() => id && crtMode.set(id, false)} />{/await}
{/if}
