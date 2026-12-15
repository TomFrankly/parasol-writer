<!--
  @component
  Send's settings (what Markup's Send does with the queued notes), as the app gave them in
  `configureMarkup({ send: { options } })`. Each one is remembered in this browser. Markup's
  toolbar shows it in a panel; an app's own page can show it too.
-->
<script lang="ts">
	import * as Select from '@parasolui/ui/select';
	import { Switch } from '@parasolui/ui/switch';
	import { markup, markupConfig, saveMarkup, sendSettings } from './state.svelte';

	let { inline = false }: {
		/** Keeps the project menu inside this panel (Markup's own UI is mounted apart from the app's portals). */
		inline?: boolean;
	} = $props();

	const values = $derived.by(() => {
		void markup.version;
		return sendSettings();
	});

	function set(id: string, value: boolean | string) {
		markup.settings = { ...markup.settings, [id]: value };
		saveMarkup();
	}
</script>

<div class="space-y-2" data-testid="markup-send-settings">
	{#each markupConfig.send?.options ?? [] as o (o.id)}
		{#if o.type === 'switch'}
			<label class="flex items-center justify-between gap-3">
				<span class="min-w-0">
					<span class="text-body block">{o.label}</span>
					{#if o.tip}<span class="text-muted-foreground text-caption block">{o.tip}</span>{/if}
				</span>
				<Switch checked={values[o.id] === true} onCheckedChange={(v) => set(o.id, v)} aria-label={o.label} data-testid="markup-send-{o.id}" />
			</label>
		{:else if !o.when || values[o.when] === true}
			{@const choices = o.choices()}
			{@const value = String(values[o.id] ?? '')}
			<div class="flex items-center justify-between gap-3">
				<span class="text-body min-w-0 shrink-0">{o.label}</span>
				<Select.Root type="single" {value} onValueChange={(v) => set(o.id, v)}>
					<Select.Trigger size="sm" class="max-w-[60%] min-w-0" aria-label={o.label} data-testid="markup-send-{o.id}">
						<span class="truncate">{choices.find((c) => c.value === value)?.label ?? 'None'}</span>
					</Select.Trigger>
					<Select.Content align="end" portalProps={{ disabled: inline }}>
						{#each choices as c (c.value)}<Select.Item value={c.value} label={c.label} />{/each}
					</Select.Content>
				</Select.Root>
			</div>
		{/if}
	{/each}
</div>
