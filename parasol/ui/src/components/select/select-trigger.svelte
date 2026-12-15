<script lang="ts">
	import ParasolIcon from "../../icon.svelte";
	import { Select as SelectPrimitive } from "bits-ui";
	import { cn } from "../../utils.js";
	import { selectIds } from "./ids.svelte.js";

	let {
		ref = $bindable(null),
		class: className,
		children,
		child,
		size = "default",
		look = "kit",
		...restProps
	}: SelectPrimitive.TriggerProps & {
		/** The trigger's height: 'default', or 'sm' for a shorter one. Default: 'default'. */
		size?: "sm" | "default";
		/** Parasol UI: "parasol" drops the kit's classes and chevron: the trigger is the `child` snippet's own
		 * element (a kit Button), styled by its caller (RevDropdownSelect). */
		look?: "kit" | "parasol";
	} = $props();

	// Parasol UI: a select-only combobox (APG): Bits UI's trigger is a plain button carrying
	// aria-activedescendant, which a button can't have, and its name hides the value it shows.
	const ids = selectIds();
	$effect.pre(() => {
		if (ids && restProps.id) ids.trigger = restProps.id;
	});
	const link = $derived({
		role: "combobox" as const,
		id: restProps.id ?? ids?.trigger,
		"aria-controls": ids?.open() ? ids.content : undefined,
	});
</script>

{#if look === "parasol"}
	<SelectPrimitive.Trigger
		bind:ref
		data-slot="select-trigger"
		{...link}
		class={className}
		{child}
		{...restProps}
	>
		{@render children?.()}
	</SelectPrimitive.Trigger>
{:else}
<SelectPrimitive.Trigger
	bind:ref
	data-slot="select-trigger"
	{...link}
	data-size={size}
	class={cn(
		"border-input data-placeholder:text-parasol-control-placeholder dark:bg-input/30 dark:hover:bg-input/50 parasol-focus aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 gap-1.5 rounded-lg border bg-transparent py-2 pr-2 pl-2.5 text-body transition-colors select-none aria-invalid:ring-3 data-[size=default]:h-8 data-[size=sm]:h-7 data-[size=sm]:rounded-[min(var(--radius-md),10px)] *:data-[slot=select-value]:flex *:data-[slot=select-value]:gap-1.5 [&_svg:not([class*='size-'])]:size-4 flex w-fit items-center justify-between whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center [&_svg]:pointer-events-none [&_svg]:shrink-0",
		className
	)}
	{...restProps}
>
	{@render children?.()}
	<ParasolIcon name="lucide:chevron-down" class="text-muted-foreground size-4 pointer-events-none" />
</SelectPrimitive.Trigger>
{/if}
