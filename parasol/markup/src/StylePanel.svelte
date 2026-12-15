<!--
  @component
  The Style tool's panel: a design app's property panel for the part Markup has open. A fixed
  header (the part, its source line, Parent, Duplicate, Reset All, Close; drag it to move the
  panel) and a search for any CSS property sit over a body that scrolls, never taller than the
  window. The body is every property in folding groups (Layout, Size, Spacing, Position,
  Typography, Fill, Border, Effects, Overflow, then Other: what the part's own styles set), each
  with the kit's field for its kind (style-props.ts). Drag a number's name to scrub it (Shift
  for round values, ⌘ for fine), double-click the name to go back to the page's own value. A
  property that differs from the page has a dot and its own Reset.
-->
<script module lang="ts">
	/** Which groups are open, kept from one part to the next. */
	const openGroups = $state<Record<string, boolean>>({});
</script>

<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { ParasolIcon } from '@parasolui/ui/icon';
	import { Button } from '@parasolui/ui/button';
	import { Input } from '@parasolui/ui/input';
	import { NumberField } from '@parasolui/ui/number-field';
	import { ColorPicker } from '@parasolui/ui/color-picker';
	import * as Select from '@parasolui/ui/select';
	import { SegmentedControl, SettingRow, shellTooltip } from '@parasolui/ui/desktop';
	import { setShadcnPortalTarget } from '@parasolui/ui/overlay';
	import { isMacOs } from '@parasolui/ui/shortcut-keys';
	import FontPicker from './FontPicker.svelte';
	import { loadFont } from './fonts';
	import { pxOf, rgbToHex, stepNumber } from './computed';
	import { familyOf } from './live';
	import { describe } from './source';
	import { GROUPED, STYLE_GROUPS, defOf, parseNumber, searchProps, shows, sidesEqual, type PropDef, type PropGroup, type Styling } from './style-props';

	let {
		host,
		styling,
		changed,
		style,
		height = $bindable(0),
		setStyle,
		resetAll,
		onparent,
		onduplicate,
		onclose,
		onhandledown
	}: {
		/** Markup's root: the panel's dropdowns and color picker open in it, over the page. */
		host: HTMLElement;
		styling: Styling;
		/** The part has a style mark. */
		changed: boolean;
		/** Where the panel sits (left, top, width, max-height). */
		style: string;
		height?: number;
		/** Tries `value` for `prop`; `sides` are the longhands a shorthand covers. */
		setStyle: (prop: string, value: string, sides?: readonly string[]) => void;
		resetAll: () => void;
		onparent: () => void;
		onduplicate: () => void;
		onclose: () => void;
		onhandledown: (e: PointerEvent) => void;
	} = $props();

	setShadcnPortalTarget(() => host);

	const DUPLICATE_KEYS = isMacOs() ? ['⌘', 'D'] : ['Ctrl', 'D'];
	const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];
	/** A pressed toggle (Bold on) shows as the kit's open-menu fill. */
	const PRESSED = 'aria-pressed:bg-(--parasol-tint-active) aria-pressed:text-foreground';
	/** The controls' column: every field the same width, so a column of rows lines up. */
	const FIELD_W = 'w-32';

	let query = $state('');
	/** Boxes shown side by side (padding's four sides), by shorthand. */
	const independent = new SvelteSet<string>();
	// A new part starts with each box linked when its sides match.
	$effect.pre(() => {
		const { el, base } = styling;
		void el;
		independent.clear();
		for (const g of STYLE_GROUPS) for (const p of g.props) if (p.sides && !sidesEqual(p.sides.map((s) => base[s] ?? ''))) independent.add(p.prop);
	});

	const isOpen = (g: PropGroup) => openGroups[g.id] ?? g.open;

	/** What a property is now: as changed, else as the browser draws it. */
	function valueOf(prop: string) {
		const v = styling.values[prop];
		if (v != null) return v;
		const now = getComputedStyle(styling.el).getPropertyValue(prop).trim();
		return defOf(prop).kind === 'color' && /^rgba?\(/.test(now) && !/\)\s+\S/.test(now) ? rgbToHex(now) : now;
	}
	const baseOf = (prop: string) => styling.base[prop] ?? valueOf(prop);
	const isChanged = (prop: string) => styling.values[prop] != null && styling.values[prop] !== baseOf(prop);
	const defChanged = (p: PropDef) => [p.prop, ...(p.sides ?? []), ...(p.covers ?? [])].some(isChanged);

	/** Sets a property and keeps it in Other when no group edits it. */
	function set(prop: string, value: string, sides?: readonly string[]) {
		setStyle(prop, value, sides);
		if (!GROUPED.has(prop) && !styling.declared.includes(prop)) styling.declared.push(prop);
	}
	function reset(p: PropDef) {
		for (const s of p.sides ?? []) styling.values[s] = baseOf(s);
		for (const c of p.covers ?? []) set(c, baseOf(c));
		set(p.prop, baseOf(p.prop), p.sides);
	}

	// ——— Numbers ———

	/** A number property's value as a number and its unit, or null for a keyword (auto, none). */
	function numberOf(p: PropDef, value: string): { n: number; unit: string } | null {
		if (p.percent) {
			const n = Number.parseFloat(value);
			return Number.isFinite(n) ? { n: Math.round(n * 100), unit: '%' } : null;
		}
		if (value === 'normal' && (p.prop === 'line-height' || p.prop === 'letter-spacing')) return { n: pxOf(p.prop, value, styling.size), unit: 'px' };
		const parsed = parseNumber(value);
		if (!parsed) return null;
		return { n: parsed.n, unit: parsed.unit || (parsed.n === 0 ? (p.unit ?? '') : '') };
	}
	/** Where a drag starts on a keyword: the size the part is drawn at, else 0. */
	function startOf(p: PropDef) {
		const r = styling.el.getBoundingClientRect();
		if (/width$/.test(p.prop)) return Math.round(r.width);
		if (/height$/.test(p.prop)) return Math.round(r.height);
		return 0;
	}
	const unitOf = (p: PropDef, value: string) => numberOf(p, value)?.unit ?? p.unit ?? 'px';
	const write = (p: PropDef, n: number, unit: string) => (p.percent ? String(Math.round(n) / 100) : `${n}${unit}`);
	/** A finer step for a value in em or rem. */
	const stepOf = (p: PropDef, unit: string) => (unit === 'em' || unit === 'rem' ? 0.05 : (p.step ?? 1));

	function scrubOf(p: PropDef) {
		return {
			get: () => numberOf(p, valueOf(p.prop))?.n ?? startOf(p),
			set: (n: number) => (Number.isNaN(n) ? reset(p) : set(p.prop, write(p, n, unitOf(p, valueOf(p.prop))))),
			min: p.min,
			max: p.max,
			step: stepOf(p, unitOf(p, valueOf(p.prop))),
			// One step a pixel, as design apps drag a length; a coarse number (weight) spreads its range over the drag.
			perPx: (p.step ?? 1) > 1 ? undefined : stepOf(p, unitOf(p, valueOf(p.prop))),
			// A double-click sets NaN, which `set` takes as "back to the page's own value": a keyword
			// such as auto comes back as itself, not as a number.
			reset: Number.NaN
		};
	}

	// ——— Boxes (padding, margin, radius) ———

	const sideNumber = (side: string) => parseNumber(valueOf(side))?.n ?? 0;
	/** Sets all four sides at once: the shorthand, over any side set on its own. */
	function setAll(p: PropDef, n: number) {
		setAllTo(p, `${n}px`);
	}
	/** Sets all four sides to one typed value. */
	function setAllTo(p: PropDef, v: string) {
		for (const s of p.sides!) styling.values[s] = v;
		set(p.prop, v, p.sides);
	}
	function sideScrub(p: PropDef, side?: string) {
		const s0 = p.sides![0];
		return {
			get: () => sideNumber(side ?? s0),
			set: (n: number) => (side ? set(side, `${n}px`) : setAll(p, n)),
			min: p.min,
			max: p.max,
			step: 1,
			perPx: 1,
			reset: parseNumber(baseOf(side ?? s0))?.n ?? 0
		};
	}
	function toggleIndependent(p: PropDef) {
		if (independent.has(p.prop)) independent.delete(p.prop);
		else independent.add(p.prop);
	}

	// ——— Format toggles ———

	function toggleWord(prop: string, word: string) {
		const words = valueOf(prop).split(/\s+/).filter((w) => w && w !== 'none');
		const next = words.includes(word) ? words.filter((w) => w !== word) : [...words, word];
		set(prop, next.join(' ') || 'none');
	}
	const hasWord = (prop: string, word: string) => valueOf(prop).split(/\s+/).includes(word);
	const isBold = () => Number(valueOf('font-weight')) >= 600;
	const isItalic = () => /italic|oblique/.test(valueOf('font-style'));
	const alignOf = (v: string) => ({ start: 'left', end: 'right', '-webkit-center': 'center' })[v] ?? v;

	// ——— Colors ———

	/** Gives the part a color where it has none: the one behind it, so nothing jumps until it's changed. */
	function addColor(prop: string) {
		let at: Element | null = styling.el.parentElement;
		const colorOf = (el: Element) => {
			const now = getComputedStyle(el).getPropertyValue(prop).trim();
			return /^rgba\([^)]*,\s*0\)$|^transparent$/.test(now) ? null : rgbToHex(now);
		};
		while (at && !colorOf(at)) at = at.parentElement;
		const behind = at ? colorOf(at) : null;
		set(prop, behind?.startsWith('#') ? behind : rgbToHex(getComputedStyle(document.body).color));
	}

	// ——— Free text ———

	/** Arrow keys step a value's first number, Shift by 10, Option by 0.1, as in an inspector. */
	function stepKey(e: KeyboardEvent, prop: string) {
		if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
		const by = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1);
		const next = stepNumber(e.currentTarget instanceof HTMLInputElement ? e.currentTarget.value : '', by);
		if (next == null) return;
		e.preventDefault();
		set(prop, next);
	}

	// ——— Fonts: the highlighted family shows on the part before it's picked ———

	let previewing: { el: HTMLElement; value: string; priority: string } | null = null;
	function previewFont(family: string | null) {
		const el = styling.el;
		if (!(el instanceof HTMLElement)) return;
		if (family) {
			previewing ??= { el, value: el.style.getPropertyValue('font-family'), priority: el.style.getPropertyPriority('font-family') };
			void loadFont(family, WEIGHTS);
			el.style.setProperty('font-family', `'${family}'`, 'important');
		} else if (previewing) {
			const p = previewing;
			previewing = null;
			if (p.value) p.el.style.setProperty('font-family', p.value, p.priority);
			else p.el.style.removeProperty('font-family');
		}
	}
	// A preview never outlives its part.
	$effect(() => {
		void styling.el;
		return () => previewFont(null);
	});
	function pickFont(family: string) {
		previewing = null;
		void loadFont(family, WEIGHTS);
		set('font-family', `'${family}'`);
	}

	// ——— Search ———

	/** Every property the browser knows for the part, for the search. */
	const known = $derived.by(() => {
		void styling.el;
		return [...getComputedStyle(styling.el)].sort();
	});
	const found = $derived.by(() => {
		if (!query.trim()) return null;
		const r = searchProps(query, known);
		const typed = query.trim().toLowerCase();
		if (!GROUPED.has(typed) && !r.more.includes(typed) && CSS.supports(typed, 'inherit')) r.more.unshift(typed);
		return r;
	});
	/** The part's own properties no group edits. */
	const others = $derived(styling.declared.filter((p) => !GROUPED.has(p)));
	const groups = $derived(found ? found.groups : STYLE_GROUPS);
	const otherProps = $derived((found ? found.more : others).map(defOf));
</script>

<div class="parasol-markup-panel bg-popover text-popover-foreground pointer-events-auto fixed z-[2147483004] flex flex-col overflow-hidden rounded-xl border border-parasol-menu-border" {style} bind:offsetHeight={height} role="dialog" aria-label="Style" data-testid="markup-style">
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="flex shrink-0 cursor-grab touch-none items-start gap-1 border-b border-border px-3 py-2 active:cursor-grabbing" onpointerdown={onhandledown} data-testid="markup-style-handle">
		<div class="min-w-0 flex-1">
			<div class="text-body truncate font-medium">{describe(styling.el)}</div>
			<div class="text-muted-foreground text-caption truncate font-mono">{styling.source?.at ?? 'No source: only this part'}</div>
		</div>
		<Button variant="ghost" size="icon-sm" {@attach shellTooltip('Parent')} aria-label="Style its parent" onclick={onparent}><ParasolIcon name="lucide:arrow-up" /></Button>
		<Button variant="ghost" size="icon-sm" {@attach shellTooltip({ text: 'Duplicate', keys: DUPLICATE_KEYS })} aria-label="Duplicate" onclick={onduplicate} data-testid="markup-style-duplicate"><ParasolIcon name="lucide:copy-plus" /></Button>
		<Button variant="ghost" size="icon-sm" {@attach shellTooltip('Reset All')} aria-label="Reset all" disabled={!changed} onclick={resetAll} data-testid="markup-style-reset"><ParasolIcon name="lucide:rotate-ccw" /></Button>
		<Button variant="ghost" size="icon-sm" {@attach shellTooltip({ text: 'Close', keys: 'Esc' })} aria-label="Close" onclick={onclose}><ParasolIcon name="lucide:x" /></Button>
	</div>
	<div class="relative shrink-0 border-b border-border px-3 py-2">
		<ParasolIcon name="lucide:search" class="text-muted-foreground pointer-events-none absolute start-5 top-1/2 size-3.5 -translate-y-1/2" />
		<Input
			class="h-8 ps-7"
			placeholder="Search properties"
			aria-label="Search properties"
			spellcheck="false"
			autocomplete="off"
			bind:value={query}
			onkeydown={(e) => {
				if (e.key === 'Escape' && query) {
					e.preventDefault();
					e.stopPropagation();
					query = '';
				}
			}}
			data-testid="markup-style-search"
		/>
	</div>
	<div class="text-body min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="markup-style-body">
		{#each groups as g (g.id)}
			{@const props = g.props.filter((p) => found || shows(p, styling.values))}
			{@const open = found ? true : isOpen(g)}
			{#if props.length}
				<section class="border-b border-border px-3 pt-1 pb-1" aria-label={g.label} data-testid="markup-style-group-{g.id}">
					<button
						type="button"
						class="parasol-focus text-muted-foreground hover:text-foreground text-label bg-popover sticky top-0 z-[1] -mx-1 flex h-8 w-[calc(100%+0.5rem)] items-center gap-1 rounded-md px-1 font-medium"
						aria-expanded={open}
						disabled={!!found}
						onclick={() => (openGroups[g.id] = !open)}
					>
						<ParasolIcon name={open ? 'lucide:chevron-down' : 'lucide:chevron-right'} class="size-3.5" />
						<span class="flex-1 text-start">{g.label}</span>
						{#if props.some(defChanged)}<span class="bg-primary size-1 rounded-full" aria-label="Changed"></span>{/if}
					</button>
					{#if open}
						<div class="pb-1">
							{#each props as p (p.prop)}
								{@render prop(p)}
							{/each}
						</div>
					{/if}
				</section>
			{/if}
		{/each}
		{#if otherProps.length}
			<section class="px-3 pt-1 pb-2" aria-label="Other" data-testid="markup-style-group-other">
				<div class="text-muted-foreground text-label flex h-8 items-center font-medium">{found ? 'More Properties' : 'Other'}</div>
				{#each otherProps as p (p.prop)}
					{@render prop(p)}
				{/each}
			</section>
		{:else if found && !groups.length}
			<p class="text-muted-foreground text-body px-3 py-4">No property called “{query.trim()}”.</p>
		{/if}
	</div>
</div>

<!-- The Reset at the end of a row: there only while the row differs, its room always kept. -->
{#snippet resetButton(p: PropDef, label = p.label)}
	<Button variant="ghost" size="icon-xs" class={defChanged(p) ? '' : 'invisible'} {@attach shellTooltip(`Reset (was ${baseOf(p.prop)})`)} aria-label="Reset {label.toLowerCase()}" onclick={() => reset(p)} data-testid="markup-style-{p.prop}-reset"><ParasolIcon name="lucide:rotate-ccw" /></Button>
{/snippet}

<!-- A length given as a keyword (auto): typed, with the arrows stepping a number once there is one. -->
{#snippet keywordField(label: string, prop: string, change: (value: string) => void)}
	<Input class="h-8 min-w-0 flex-1" aria-label={label} spellcheck="false" autocomplete="off" value={valueOf(prop)} onchange={(e) => change(e.currentTarget.value)} onkeydown={(e) => stepKey(e, prop)} />
{/snippet}

{#snippet prop(def: PropDef)}
	{@const value = valueOf(def.prop)}
	<!-- A property no group lists gets a number field when its value is one (outline-width: 2px). -->
	{@const p = def.kind === 'text' && !GROUPED.has(def.prop) && parseNumber(value) ? { ...def, kind: 'number' as const, unit: '' } : def}
	<div data-testid="markup-style-{p.prop}">
		{#if p.kind === 'number'}
			{@const num = numberOf(p, value)}
			<SettingRow label={p.label} size="sm" scrub={scrubOf(p)} changed={isChanged(p.prop)}>
				<div class="flex {FIELD_W} items-center justify-end">
					{#if num}
						<NumberField
							class="min-w-0 flex-1"
							label={p.label}
							min={p.min}
							max={p.max}
							step={stepOf(p, num.unit)}
							unit={num.unit}
							reset={numberOf(p, baseOf(p.prop))?.n}
							bind:value={() => numberOf(p, valueOf(p.prop))?.n ?? 0, (n) => set(p.prop, write(p, n, num.unit))}
						/>
					{:else}
						<Input class="h-8 min-w-0 flex-1" aria-label={p.label} spellcheck="false" autocomplete="off" {value} onchange={(e) => set(p.prop, e.currentTarget.value)} onkeydown={(e) => stepKey(e, p.prop)} />
					{/if}
				</div>
				{@render resetButton(p)}
			</SettingRow>
		{:else if p.kind === 'sides'}
			{@const apart = independent.has(p.prop)}
			{@const isRadius = p.prop === 'border-radius'}
			<SettingRow label={p.label} size="sm" scrub={apart ? undefined : sideScrub(p)} changed={!apart && defChanged(p)}>
				<div class="flex {FIELD_W} items-center justify-end gap-1">
					{#if !apart}
						{#if parseNumber(valueOf(p.sides![0]))}
							<NumberField class="min-w-0 flex-1" label={p.label} min={p.min} max={p.max} unit="px" reset={sideScrub(p).reset} bind:value={() => sideNumber(p.sides![0]), (n) => setAll(p, n)} />
						{:else}
							{@render keywordField(p.label, p.sides![0], (v) => setAllTo(p, v))}
						{/if}
					{/if}
					<Button
						class={PRESSED}
						variant="ghost"
						size="icon-sm"
						aria-pressed={apart}
						aria-label={isRadius ? 'Independent corners' : 'Independent sides'}
						{@attach shellTooltip(isRadius ? 'Independent Corners' : 'Independent Sides')}
						onclick={() => toggleIndependent(p)}
						data-testid="markup-style-{p.prop}-independent"><ParasolIcon name="lucide:scan" /></Button
					>
				</div>
				{@render resetButton(p)}
			</SettingRow>
			{#if apart}
				{#each p.sides! as side, i (side)}
					{@const sideLabel = p.sideLabels![i]}
					<div data-testid="markup-style-{side}">
						<SettingRow label={sideLabel} size="sm" sub scrub={sideScrub(p, side)} changed={isChanged(side)}>
							<div class="flex {FIELD_W} items-center justify-end">
								{#if parseNumber(valueOf(side))}
									<NumberField class="min-w-0 flex-1" label="{p.label} {sideLabel.toLowerCase()}" min={p.min} max={p.max} unit="px" reset={sideScrub(p, side).reset} bind:value={() => sideNumber(side), (n) => set(side, `${n}px`)} />
								{:else}
									<!-- A keyword (an auto margin) is shown as the page has it. -->
									{@render keywordField(`${p.label} ${sideLabel.toLowerCase()}`, side, (v) => set(side, v))}
								{/if}
							</div>
							{@render resetButton({ ...p, prop: side, sides: undefined }, `${p.label} ${sideLabel}`)}
						</SettingRow>
					</div>
				{/each}
			{/if}
		{:else if p.kind === 'color'}
			<SettingRow label={p.label} size="sm" changed={isChanged(p.prop)}>
				<div class="flex {FIELD_W} items-center justify-end gap-1">
					{#if value.startsWith('#')}
						<ColorPicker class="min-w-0 flex-1" label={p.label} value={value.slice(0, 7)} onpick={(hex) => set(p.prop, hex)} />
						{#if p.prop !== 'color'}
							<Button variant="ghost" size="icon-sm" {@attach shellTooltip('Remove')} aria-label="Remove {p.label.toLowerCase()}" onclick={() => set(p.prop, 'transparent')}><ParasolIcon name="lucide:minus" /></Button>
						{/if}
					{:else}
						<span class="text-muted-foreground text-label min-w-0 flex-1 truncate font-mono" {@attach shellTooltip(value)}>{value === 'transparent' || /rgba\([^)]*,\s*0\)/.test(value) ? 'None' : value}</span>
						<Button variant="ghost" size="icon-sm" {@attach shellTooltip('Add')} aria-label="Add {p.label.toLowerCase()}" onclick={() => addColor(p.prop)}><ParasolIcon name="lucide:plus" /></Button>
					{/if}
				</div>
				{@render resetButton(p)}
			</SettingRow>
		{:else if p.kind === 'icons'}
			<SettingRow label={p.label} size="sm" changed={isChanged(p.prop)}>
				<div class="flex {FIELD_W} items-center justify-end">
					<SegmentedControl label={p.label} labels="hide" fit={false} value={alignOf(value)} options={p.choices!.map((c) => ({ value: c.value, label: c.label, icon: c.icon }))} onchange={(v) => set(p.prop, v)} />
				</div>
				{@render resetButton(p)}
			</SettingRow>
		{:else if p.kind === 'select'}
			{@const options = p.choices!.some((c) => c.value === value) ? p.choices! : [{ value, label: value }, ...p.choices!]}
			<SettingRow label={p.label} size="sm" changed={isChanged(p.prop)}>
				<Select.Root type="single" {value} onValueChange={(v) => set(p.prop, v)}>
					<Select.Trigger size="sm" class={FIELD_W} aria-label={p.label}><span class="truncate">{value}</span></Select.Trigger>
					<Select.Content align="end">
						{#each options as o (o.value)}<Select.Item value={o.value} label={o.label} />{/each}
					</Select.Content>
				</Select.Root>
				{@render resetButton(p)}
			</SettingRow>
		{:else if p.kind === 'font'}
			{@const fontChanged = isChanged('font-family')}
			<SettingRow label={p.label} size="sm" changed={fontChanged}>
				<div class="{FIELD_W} min-w-0">
					<FontPicker label="Font" value={fontChanged ? familyOf(value) : styling.real} onpick={pickFont} onpreview={previewFont} />
				</div>
				{@render resetButton(p)}
			</SettingRow>
		{:else if p.kind === 'format'}
			<SettingRow label={p.label} size="sm" changed={defChanged(p)}>
				<div class="flex {FIELD_W} justify-end gap-0.5" role="group" aria-label="Format">
					<Button class={PRESSED} variant="ghost" size="icon-sm" aria-pressed={isBold()} aria-label="Bold" {@attach shellTooltip('Bold')} data-testid="markup-style-bold" onclick={() => set('font-weight', isBold() ? '400' : '700')}><ParasolIcon name="lucide:bold" /></Button>
					<Button class={PRESSED} variant="ghost" size="icon-sm" aria-pressed={isItalic()} aria-label="Italic" {@attach shellTooltip('Italic')} data-testid="markup-style-italic" onclick={() => set('font-style', isItalic() ? 'normal' : 'italic')}><ParasolIcon name="lucide:italic" /></Button>
					<Button class={PRESSED} variant="ghost" size="icon-sm" aria-pressed={hasWord('text-decoration-line', 'underline')} aria-label="Underline" {@attach shellTooltip('Underline')} onclick={() => toggleWord('text-decoration-line', 'underline')}><ParasolIcon name="lucide:underline" /></Button>
					<Button class={PRESSED} variant="ghost" size="icon-sm" aria-pressed={hasWord('text-decoration-line', 'line-through')} aria-label="Strikethrough" {@attach shellTooltip('Strikethrough')} onclick={() => toggleWord('text-decoration-line', 'line-through')}><ParasolIcon name="lucide:strikethrough" /></Button>
				</div>
				{@render resetButton(p)}
			</SettingRow>
		{:else}
			<SettingRow label={p.label} size="sm" changed={isChanged(p.prop)}>
				<Input
					class="h-8 {FIELD_W} font-mono"
					aria-label={p.label}
					spellcheck="false"
					autocomplete="off"
					{value}
					oninput={(e) => set(p.prop, e.currentTarget.value)}
					onkeydown={(e) => stepKey(e, p.prop)}
					{@attach shellTooltip(isChanged(p.prop) ? `Was ${baseOf(p.prop)}` : undefined)}
				/>
				{@render resetButton(p)}
			</SettingRow>
		{/if}
	</div>
{/snippet}
