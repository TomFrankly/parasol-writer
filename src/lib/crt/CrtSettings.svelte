<!-- CRT Mode's settings, as rows: in Settings › CRT Mode, and in the popover on the page's bar, where each change shows on the page beside it. -->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { SettingRow } from '@parasolui/ui/desktop'
	import * as Select from '@parasolui/ui/select'
	import { Slider } from '@parasolui/ui/slider'
	import { Switch } from '@parasolui/ui/switch'
	import { CRT_DEFAULTS, crtSettings } from './crt-settings.svelte'
	import { crtSections } from './settings-list'

	const sections = $derived(crtSections(crtSettings.current))
</script>

<div class="pw-crt-settings">
	{#each sections as section (section.id)}
		<section aria-labelledby="pw-crt-{section.id}">
			<h3 id="pw-crt-{section.id}">{section.label}</h3>
			{#each section.settings as row (row.id)}
				<SettingRow label={row.label} size="sm" sub={row.sub}>
					{#if row.kind === 'choice'}
						<Select.Root type="single" value={row.value} onValueChange={(v) => v && row.set(v)}>
							<Select.Trigger size="sm" aria-label={row.label} data-testid="crt-{row.id}">{row.shown}</Select.Trigger>
							<Select.Content align="end">
								{#each row.options as o (o.value)}<Select.Item value={o.value} label={o.label} />{/each}
							</Select.Content>
						</Select.Root>
					{:else if row.kind === 'amount'}
						{@const percent = Math.round(row.value * 100)}
						<div class="pw-crt-amount">
							<Slider type="single" bind:value={() => percent, (v) => row.set(v / 100)} min={0} max={100} step={1} aria-label={row.label} aria-valuetext="{percent}%" data-testid="crt-{row.id}" />
							<span>{percent}%</span>
						</div>
					{:else}
						<Switch bind:checked={() => row.value, (on) => row.set(on)} aria-label={row.label} data-testid="crt-{row.id}" />
					{/if}
				</SettingRow>
			{/each}
		</section>
	{/each}
	<div class="pw-crt-reset"><Button variant="outline" size="sm" onclick={() => Object.assign(crtSettings.current, CRT_DEFAULTS)} data-testid="crt-reset">Reset to Defaults</Button></div>
</div>

<style>
	.pw-crt-settings {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-4);
	}
	h3 {
		margin: 0 0 var(--parasol-space-1);
		font-size: var(--parasol-type-label);
		font-weight: var(--parasol-font-weight-medium);
		color: var(--muted-foreground);
	}
	.pw-crt-amount {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		width: calc(var(--parasol-space-12) * 3);
	}
	.pw-crt-amount > span {
		flex: none;
		width: 4ch;
		text-align: end;
		font-size: var(--parasol-type-label);
		font-variant-numeric: tabular-nums;
		color: var(--muted-foreground);
	}
	.pw-crt-reset {
		display: flex;
		justify-content: flex-end;
	}
</style>
