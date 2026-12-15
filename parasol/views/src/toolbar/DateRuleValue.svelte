<!--
  A date rule's value in its chip's editor (FilterRuleCard `editor`), as Notion's date filter:

  - A day ("is", "is before", …): one list you can type in. It offers the named days (Today, One
    week ago…), filters them as you type, and reads a typed date with the kit's reader (chrono-node:
    "dec 9", "next friday", "12/9/2026") as a row to pick. Under it the month, where a picked day
    is the date. A named day moves with the calendar; a typed or picked one is fixed.
  - "is relative to today" (`argKind: 'span'`): This, Past or Next; how many; day, week, month or
    year. The month under it shows the days that covers today, and can't be picked on.
  - "is between" (`argKind: 'range'`): the kit's date panel with its start and end fields. The rule
    takes the range once both ends are in.

  The kit's date panel and reader load the first time a date rule is edited (lazy, like a date cell's).
-->
<script lang="ts" module>
	import { lazy } from '../parts/lazy.svelte'

	/** The kit's reader of typed dates and its day format, with chrono-node in (a date typed in words reads only once it has loaded). */
	const dateTools = lazy(() => import('@parasolui/ui/date-picker'), 'The date reader', {
		pick: async (m) => {
			// Without chrono a date typed as digits still reads.
			await m.loadDateParser().catch((err) => console.error("The date reader didn't load", err))
			return { parse: m.parseTypedDate, format: m.formatDay }
		},
	})
</script>

<script lang="ts">
	import { untrack } from 'svelte'
	import { Combobox } from '@parasolui/ui/combobox'
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { Field } from '../core/model'
	import type { KindDefs } from '../core/kinds'
	import { dayOf, type FilterOp } from '../core/types'
	import { dateRange, dateRangeName, isRelativeDate, MAX_SPAN_COUNT, readSpan, relativeDay, relativeSpan, spanName, type DateUnit } from '../core/relative-dates'
	import type { FilterRule } from '../core/view'
	import { datePanel } from '../parts/CellEditor.svelte'
	import { pick } from '../parts/button-looks'
	import PanelPick from './PanelPick.svelte'
	import { ruleValueText } from './rule-summary'

	let { rule, f, op, kinds, onclose }: { rule: FilterRule; f: Field; op: FilterOp; kinds?: KindDefs; onclose?: () => void } = $props()

	const DatePanel = $derived(datePanel.current)
	$effect.pre(() => {
		datePanel.preload()
		dateTools.preload()
	})
	/** A new panel: its month follows a value set from outside it (the list, the span's parts). */
	let panelKey = $state(0)
	const closed = (reason: string) => reason === 'escape' && onclose?.()

	// ---- A day ----
	type Row = { value: string; label: string; typed?: boolean }
	let open = $state(false)
	let query = $state('')
	const rows = $derived.by((): Row[] => {
		const named: Row[] = op.argChoices ?? []
		const q = query.trim().toLowerCase()
		if (!q) return named
		const hits = named.filter((c) => c.label.toLowerCase().includes(q))
		const got = dateTools.current?.parse(query, new Date())
		return got ? [...hits, { value: got.day, label: dateTools.current!.format(got.day), typed: true }] : hits
	})
	const dayNow = $derived(relativeDay(rule.value, new Date()) ?? dayOf(rule.value ?? null))
	const valueText = $derived(ruleValueText(f, op, rule.value ?? null, kinds))
	function setDay(value: string) {
		rule.value = value
		panelKey++
	}

	// ---- A span relative to today ----
	const DIRS = [
		{ id: 'this', label: 'This' },
		{ id: 'past', label: 'Past' },
		{ id: 'next', label: 'Next' },
	] as const
	type Dir = (typeof DIRS)[number]['id']
	const UNITS: DateUnit[] = ['day', 'week', 'month', 'year']
	const span = $derived(readSpan(rule.value))
	const count = $derived(span && span.dir !== 'this' ? span.count : 1)
	const unitLabel = (u: DateUnit) => (span && span.dir !== 'this' && count !== 1 ? `${u}s` : u)
	const spanDays = $derived(relativeSpan(rule.value, new Date()))
	/** The month a span's days show in: today's, which every span holds (a span that began years ago would open there). */
	const todayDay = () => relativeSpan('this_day', new Date())![0]
	function setSpan(dir: Dir, n: number, unit: DateUnit) {
		rule.value = spanName(dir, n, unit)
		panelKey++
	}
	function typeCount(text: string) {
		const n = Number(text)
		if (!span || span.dir === 'this' || !Number.isInteger(n) || n < 1 || n > MAX_SPAN_COUNT) return
		setSpan(span.dir, n, span.unit)
	}

	// ---- Two days ----
	const range = $derived(dateRange(rule.value))
	let from = $state<string | null>(untrack(() => range?.[0] ?? null))
	let to = $state<string | null>(untrack(() => range?.[1] ?? null))
	/** Both ends make the rule's value; with one, the rule waits (a rule with no value filters nothing). */
	function setRange(a: string | null, b: string | null) {
		const next = a && b ? dateRangeName(a.slice(0, 10), b.slice(0, 10)) : null
		if (next !== (rule.value ?? null)) rule.value = next
	}
</script>

{#if op.argKind === 'span'}
	<div class="dvp-editor-row" data-testid="filter-span">
		<PanelPick items={[...DIRS]} key={(d) => d.id} label={(d) => d.label} search={false} selected={(d) => d.id === span?.dir} onSelect={(d) => setSpan(d.id, count, span?.unit ?? 'week')} listLabel="Direction" name="Direction" value={DIRS.find((d) => d.id === span?.dir)?.label ?? 'Pick…'} class="min-w-20 flex-1" testid="filter-span-dir" itemTestid={(d) => `filter-span-dir-${d.id}`} />
		{#if span && span.dir !== 'this'}
			<Input class="dvp-part-input dvp-editor-count" type="number" min="1" max={MAX_SPAN_COUNT} step="1" inputmode="numeric" aria-label="How many" value={count} oninput={(e) => typeCount(e.currentTarget.value)} onblur={(e) => (e.currentTarget.value = String(count))} data-testid="filter-span-count" />
		{/if}
		<PanelPick items={UNITS} key={(u) => u} label={unitLabel} search={false} selected={(u) => u === span?.unit} onSelect={(u) => setSpan(span?.dir ?? 'this', count, u)} listLabel="Unit" name="Unit" value={span ? unitLabel(span.unit) : 'Pick…'} class="min-w-20 flex-1" testid="filter-span-unit" itemTestid={(u) => `filter-span-unit-${u}`} />
	</div>
	<div class="dvp-editor-date" data-testid="filter-date" data-value={spanDays?.[0] ?? ''} data-end={spanDays?.[1] ?? ''}>
		{#key panelKey}
			{#if DatePanel}<DatePanel value={spanDays?.[0] ?? null} end={spanDays?.[1] ?? null} endDate={!!spanDays} month={todayDay()} label={f.name} fields={false} readonly times={false} clearable={false} surface={false} autofocus={false} onclose={closed} />{/if}
		{/key}
	</div>
{:else if op.argKind === 'range'}
	<div class="dvp-editor-date" data-testid="filter-date" data-value={range?.[0] ?? ''} data-end={range?.[1] ?? ''}>
		{#if DatePanel}<DatePanel bind:value={from} bind:end={to} endDate label={f.name} times={false} clearable={false} surface={false} autofocus={range ? false : 'field'} onchange={(c) => setRange(c.value, c.end)} onclose={closed} />{/if}
	</div>
{:else}
	<Combobox
		bind:open
		bind:query
		search
		searchPlaceholder="Select or type a date…"
		emptyText={query.trim() ? 'Type a date like Dec 9, or tomorrow' : 'Type a date'}
		listLabel="Values"
		items={rows}
		key={(r) => (r.typed ? `typed:${r.value}` : r.value)}
		label={(r) => r.label}
		selected={(r) => r.value === rule.value}
		onSelect={(r) => setDay(r.value)}
		onOpenChange={(o) => {
			if (!o) query = ''
		}}
		align="start"
		class="min-w-64"
	>
		{#snippet trigger({ props })}
			<Button {...props} variant="outline" size="sm" class="rounded-lg {pick} w-full" aria-label="Value: {valueText || 'Select or type a date…'}" data-testid="filter-value-choice">
				{#if valueText}<span>{valueText}</span>{:else}<span class="text-muted-foreground">Select or type a date…</span>{/if}
				<ParasolIcon name="lucide:chevron-down" class="ms-auto size-3.5 shrink-0 text-muted-foreground" />
			</Button>
		{/snippet}
		{#snippet item(r)}
			<span class="truncate" data-testid="filter-value-{r.typed ? 'typed' : r.value}">{r.label}</span>
		{/snippet}
	</Combobox>
	<div class="dvp-editor-date" data-testid="filter-date" data-value={dayNow}>
		{#key panelKey}
			{#if DatePanel}<DatePanel value={dayNow || null} label={f.name} fields={false} times={false} clearable={false} surface={false} autofocus={false} onchange={(c) => c.value && (rule.value = c.value.slice(0, 10))} onclose={closed} />{/if}
		{/key}
	</div>
{/if}
{#if isRelativeDate(rule.value)}<p class="dvp-editor-note" data-testid="filter-relative-note">Filter will update with the current date</p>{/if}
