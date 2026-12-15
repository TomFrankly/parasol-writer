<!--
  @component
  Markup's Google Fonts picker, for the Style tool: a button with the family, which opens the kit's
  Combobox floating over the panel (it portals into Markup's root, which StylePanel sets). Popular
  families come first; more load as you scroll, and typing searches the whole catalog. Each name is
  drawn in its own typeface, loading only the letters of the names in view; moving through the list
  with the keys, or searching, tries the family on the part (`onpreview`).
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon';
	import { Button } from '@parasolui/ui/button';
	import { Combobox } from '@parasolui/ui/combobox';
	import { shellTooltip } from '@parasolui/ui/desktop';
	import { fontCatalog, loadFontName, previewFamily, type FontEntry } from './fonts';

	let {
		value,
		label,
		onpick,
		onpreview
	}: {
		value: string;
		label: string;
		/** After a family is picked. */
		onpick: (family: string) => void;
		/** The highlighted family while the list is open, and null when it closes, to try it before picking. */
		onpreview?: (family: string | null) => void;
	} = $props();

	const PAGE = 40;

	let query = $state('');
	let fonts = $state<FontEntry[]>([]);
	let shown = $state(PAGE);

	const matches = $derived.by(() => {
		const q = query.trim().toLowerCase();
		if (!q) return fonts;
		const starts = fonts.filter((f) => f.family.toLowerCase().startsWith(q));
		const rest = fonts.filter((f) => !f.family.toLowerCase().startsWith(q) && f.family.toLowerCase().includes(q));
		return [...starts, ...rest];
	});
	const visible = $derived(matches.slice(0, shown));

	async function onOpenChange(open: boolean) {
		if (!open) return onpreview?.(null);
		if (!fonts.length) fonts = await fontCatalog();
		// The chosen family is among the rows, with a page after it.
		shown = Math.max(PAGE, fonts.findIndex((f) => f.family === value) + PAGE);
	}

	function onHighlight(f: FontEntry | null, how: 'keys' | 'pointer' | 'list') {
		if (how === 'keys' || (how === 'list' && query.trim())) onpreview?.(f?.family ?? null);
	}

	function more() {
		if (shown < matches.length) shown += PAGE;
	}

	/** Loads the letters of a family's name once its row is in view (the list clips the rest). */
	function nameFont(family: string) {
		return (node: HTMLElement) => {
			const io = new IntersectionObserver((entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					loadFontName(family);
					io.disconnect();
				}
			});
			io.observe(node);
			return () => io.disconnect();
		};
	}
</script>

<div class="min-w-0 flex-1">
	<Combobox
		bind:query={() => query, (q) => ((query = q), (shown = PAGE))}
		search
		searchPlaceholder={fonts.length ? `Search ${fonts.length.toLocaleString()} fonts` : 'Search fonts'}
		emptyText={fonts.length ? 'No fonts match' : 'Loading fonts…'}
		listLabel="Fonts"
		items={visible}
		key={(f) => f.family}
		label={(f) => f.family}
		selected={(f) => f.family === value}
		onSelect={(f) => onpick(f.family)}
		{onOpenChange}
		{onHighlight}
		onListEnd={more}
	>
		{#snippet trigger({ props })}
			<Button
				{...props}
				variant="outline"
				size="sm"
				class="w-full justify-between rounded-lg font-normal"
				aria-label="{label}: {value}"
				data-testid="markup-font"
			>
				<span class="truncate">{value}</span>
				<ParasolIcon name="lucide:chevrons-up-down" class="text-muted-foreground" />
			</Button>
		{/snippet}
		{#snippet item(f)}
			<span
				class="truncate"
				style:font-family="'{f.family}', '{previewFamily(f.family)}', system-ui"
				data-testid="markup-font-option"
				{@attach nameFont(f.family)}
				{@attach shellTooltip({ text: f.family, truncated: true })}>{f.family}</span
			>
		{/snippet}
	</Combobox>
</div>
