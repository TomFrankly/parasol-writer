<!--
  One filter rule. In the Filter panel and the settings' Filter page (FilterPanel) it is a card
  that reads as a sentence: the property, the test, the value ("Status is Done"), each a button
  opening its own picker, and a ⋯ menu that duplicates it, turns it into a group of its own (at
  top level) or removes it. As a chip's `editor` (FilterChip's popover) the property and the test
  sit at the top with the ⋯ menu (Add to advanced filter, Delete filter; a `quick` filter's only
  clears its value), and the value is edited in place below: an option list, a month to pick a
  day on, a field.

  A date's value is the same in both (DateRuleValue): one list to pick a named day from or type a
  date into, with the month under it; "is relative to today" built from its parts; "is between"
  two days. The editor shows it in place; the card shows the value as one button that opens it in
  a popover, as Notion's advanced filter does. Never the browser's own date field.

  A choice or ref test's value is one or more picks: options and whole groups of options
  (pick-values' choiceRows), or the things a ref can point at (refRows), This Page first on a
  view that sits on a page (ViewConfig.page). The editor lists them
  in place (TagPicker), the card in a list from one button that shows the picked tags; a pick
  toggles, and the list stays open for the next. A ref whose resolver can't list its things
  takes a typed name.

  A test with named values that isn't a date (FilterOp.argChoices) lists them, then its typed
  value under the name the test gives it (argLabel). A test that takes only names (argTyped
  false) lists them alone.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Tag } from '@parasolui/ui/tag'
	import { TagPicker } from '@parasolui/ui/tag-picker'
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import * as DropdownMenu from '@parasolui/ui/dropdown-menu'
	import type { Hue } from '@parasolui/tokens/hues'
	import type { Field } from '../core/model'
	import { isEmpty, type FilterOp } from '../core/types'
	import type { TagOption } from '@parasolui/ui/tag-picker'
	import { asRuleValue, choiceRows, pickedIds, refRows } from './pick-values'
	import { tick } from 'svelte'
	import * as Popover from '@parasolui/ui/popover'
	import { duplicateFilter, freshRules, groupFilter, removeFilter, type FilterRule } from '../core/view'
	import type { ViewModel } from '../view-model.svelte'
	import { pick, quietIcon } from '../parts/button-looks'
	import PanelPick from './PanelPick.svelte'
	import DateRuleValue from './DateRuleValue.svelte'
	import { ruleValueText } from './rule-summary'

	/** `grouped`: the rule sits inside a group, so it can't be made one. `editor`: drawn as a chip's editor (FilterChip), which `onclose` asks to close. `quick`: a quick filter's, which stays when cleared. */
	let { vm, rule, grouped = false, editor = false, quick = false, onclose }: { vm: ViewModel; rule: FilterRule; grouped?: boolean; editor?: boolean; quick?: boolean; onclose?: () => void } = $props()

	const filterable = $derived(vm.source.fields.filter((f) => vm.canFilterBy(f)))
	const f = $derived(vm.field(rule.field))
	const opOf = (f: Field) => vm.typeOf(f).ops.find((o) => o.id === rule.op) ?? vm.typeOf(f).ops[0]

	// A new property or a test that takes another kind of value starts the value over, empty: a
	// rule with no value doesn't filter, and the value picker opens so one can be picked (Notion).
	function setField(g: Field) {
		const op = vm.typeOf(g).ops[0]
		rule.field = g.id
		rule.op = op.id
		rule.value = null
		typing = false
		if (op.arg) askValue()
	}
	function setOp(g: Field, id: string) {
		const old = vm.typeOf(g).ops.find((o) => o.id === rule.op)
		const was = old?.arg
		const op = vm.typeOf(g).ops.find((o) => o.id === id)
		// A named value (FilterOp.argChoices) means something only to a test that lists it, and a
		// test that takes only names (argTyped false: "is relative to today") has no use for a typed one.
		const named = (o?: FilterOp) => !!o?.argChoices?.some((c) => c.value === rule.value) || !!o?.argName?.(rule.value ?? null)
		const lost = (named(old) && !named(op)) || (op?.argTyped === false && !named(op) && !isEmpty(rule.value ?? null))
		rule.op = id
		// One day, two days and a span relative to today are different values (FilterOp.argKind).
		const reshaped = (old?.argKind ?? 'day') !== (op?.argKind ?? 'day')
		if (op?.arg !== was || lost || reshaped) {
			rule.value = null
			typing = false
			if (op?.arg) askValue()
		}
	}

	/**
	 * A test with named values: its typed value was picked from the list, so the field to type in
	 * shows. Kept here, not on the rule: a rule with nothing typed yet has nothing that says so.
	 */
	let typing = $state(false)
	/** The typed value's row in a test's list of named values; no named value can be this. */
	const TYPED = '\u0000typed'
	function pickValue(value: string) {
		if (value !== TYPED) {
			typing = false
			rule.value = value
			return
		}
		// From a named value to the field: it starts empty, and takes the caret.
		if (f && opOf(f).argChoices?.some((c) => c.value === rule.value)) rule.value = null
		typing = true
		askValue()
	}

	/** A quick filter's ×: the value goes, the chip stays. */
	function clearValue() {
		rule.value = null
		typing = false
	}

	/** The rows a choice or ref test picks from (undefined: a ref that takes a typed name). */
	const rowsOf = (f: Field, op: FilterOp): TagOption[] | undefined => (op.arg === 'choice' ? choiceRows(f) : op.arg === 'ref' ? refRows(f, pickedIds(rule.value ?? null), vm.view.page) : undefined)
	/** A card's pick: toggles the row in the rule's value. */
	function toggle(id: string) {
		const ids = pickedIds(rule.value ?? null)
		rule.value = asRuleValue(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])
	}

	let valueOpen = $state(false)
	let valueInput: HTMLInputElement | null = $state(null)
	/** Opens the value picker, or focuses the value field, once the picker that led here has closed. The editor's value is in place already, so there only a field takes the caret. */
	function askValue() {
		void tick().then(() =>
			requestAnimationFrame(() => {
				if (valueInput) valueInput.focus()
				else if (!editor) valueOpen = true
			}),
		)
	}
	// A rule just added (Add a rule, a column's Filter) asks for its value as it shows. A chip's
	// rule is asked by its chip, which opens this editor.
	$effect(() => {
		if (!editor && freshRules.delete(rule.id)) askValue()
	})
	// The editor opens with the caret in its field, if the value is typed.
	$effect(() => {
		if (editor) askValue()
	})
</script>

<!-- A card's date value: one button naming it, opening the chip editor's date value in a popover. -->
{#snippet datePop(f: Field, op: FilterOp)}
	{@const text = ruleValueText(f, op, rule.value ?? null, vm.kinds)}
	<Popover.Root bind:open={valueOpen}>
		<Popover.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="ghost" size="xs" class="dvp-part" aria-label="Value: {text || 'Pick…'}" data-testid="filter-date-value">
					{#if text}{text}{:else}<span class="text-muted-foreground">Pick…</span>{/if}
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content align="start" class="w-auto min-w-64 p-0" data-testid="filter-date-content">
			<div class="dvp-editor-body pt-2">
				<DateRuleValue {rule} {f} {op} kinds={vm.kinds} onclose={() => (valueOpen = false)} />
			</div>
		</Popover.Content>
	</Popover.Root>
{/snippet}

{#snippet valueField(op: FilterOp)}
	{#if op.arg !== 'date'}
		<Input bind:ref={valueInput} class="dvp-part-input" type={op.arg === 'number' ? 'number' : 'text'} placeholder="Value" aria-label="Value" value={rule.value ?? ''} oninput={(e) => (rule.value = op.arg === 'number' ? (e.currentTarget.value === '' ? null : Number(e.currentTarget.value)) : e.currentTarget.value)} data-testid="filter-value" />
	{/if}
{/snippet}

{#snippet fieldPick(f: Field)}
	<PanelPick items={filterable} key={(g) => g.id} label={(g) => g.name} icon={vm.icon} selected={(g) => g.id === f.id} onSelect={setField} listLabel={vm.words.Properties} placeholder="Find {vm.words.aProperty}">
		{#snippet button({ props })}
			<Button {...props} variant="ghost" size="xs" class="dvp-part dvp-part-prop" aria-label="Property: {f.name}" data-testid="filter-field"><ParasolIcon name={vm.icon(f)} class="size-3.5 opacity-60" />{f.name}{#if editor}<ParasolIcon name="lucide:chevron-down" class="size-3 opacity-60" />{/if}</Button>
		{/snippet}
	</PanelPick>
{/snippet}

{#snippet opPick(f: Field, op: FilterOp)}
	<PanelPick items={vm.typeOf(f).ops} key={(o) => o.id} label={(o) => o.label} search={false} selected={(o) => o.id === op.id} onSelect={(o) => setOp(f, o.id)} listLabel="Tests">
		{#snippet button({ props })}
			<Button {...props} variant="ghost" size="xs" class="dvp-part dvp-part-op" aria-label="Test: {op.label}" data-testid="filter-op">{op.label}{#if editor}<ParasolIcon name="lucide:chevron-down" class="size-3 opacity-60" />{/if}</Button>
		{/snippet}
	</PanelPick>
{/snippet}

<!-- A test's named values (a date's Today, Past week), then its typed one by the test's name for it. -->
{#snippet namedPick(op: FilterOp)}
	{@const other = op.argName?.(rule.value ?? null)}
	{@const named = op.argChoices!.find((c) => c.value === rule.value) ?? (other ? { value: String(rule.value), label: other } : undefined)}
	{@const typed = op.argTyped !== false && !named && (typing || !isEmpty(rule.value ?? null))}
	{@const own = op.argLabel ?? 'Custom'}
	<PanelPick bind:open={valueOpen} items={op.argTyped === false ? op.argChoices! : [...op.argChoices!, { value: TYPED, label: own }]} key={(c) => c.value} label={(c) => c.label} search={false} selected={(c) => (c.value === TYPED ? typed : c.value === named?.value)} onSelect={(c) => pickValue(c.value)} listLabel="Values" itemTestid={(c) => `filter-value-${c.value === TYPED ? 'typed' : c.value}`}>
		{#snippet button({ props })}
			<Button {...props} variant={editor ? 'outline' : 'ghost'} size={editor ? 'default' : 'xs'} class={editor ? `rounded-lg ${pick} w-full` : 'dvp-part'} aria-label="Value: {named?.label ?? (typed ? own : 'Pick…')}" data-testid="filter-value-choice">
				{#if named}{named.label}{:else if typed}{own}{:else}<span class="text-muted-foreground">Pick…</span>{/if}
				{#if editor}<ParasolIcon name="lucide:chevron-down" class="ms-auto size-3.5 shrink-0 text-muted-foreground" />{/if}
			</Button>
		{/snippet}
	</PanelPick>
	{#if typed}{@render valueField(op)}{/if}
{/snippet}

{#if f && editor}
	{@const op = opOf(f)}
	{@const rows = rowsOf(f, op)}
	<div class="dvp-editor" data-testid="filter-chip-editor" data-rule={rule.id}>
		<div class="dvp-editor-head">
			{@render fieldPick(f)}
			{@render opPick(f, op)}
			<DropdownMenu.Root>
				<DropdownMenu.Trigger>
					{#snippet child({ props })}
						<Button {...props} variant="ghost" size="icon-xs" class="{quietIcon} ms-auto" aria-label="{f.name} filter options" data-testid="filter-chip-menu"><ParasolIcon name="lucide:ellipsis" class="size-3.5" /></Button>
					{/snippet}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end" class="min-w-56">
					{#if quick}
						<DropdownMenu.Item disabled={isEmpty(rule.value ?? null)} onSelect={clearValue} data-testid="filter-chip-clear"><ParasolIcon name="lucide:x" />Clear filter</DropdownMenu.Item>
					{:else}
						{#if !grouped}<DropdownMenu.Item onSelect={() => groupFilter(vm.view, rule.id)} data-testid="filter-chip-advanced"><ParasolIcon name="lucide:list-filter" />Add to advanced filter</DropdownMenu.Item>{/if}
						<DropdownMenu.Item variant="destructive" onSelect={() => removeFilter(vm.view, rule.id)} data-testid="filter-chip-remove"><ParasolIcon name="lucide:trash-2" />Delete filter</DropdownMenu.Item>
					{/if}
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		</div>
		{#if rows}
			<TagPicker options={rows} multiple value={pickedIds(rule.value ?? null)} label="{f.name} {op.arg === 'ref' ? 'items' : 'options'}" placeholder={op.arg === 'ref' ? 'Find an item' : 'Find an option'} autofocus onchange={(ids) => (rule.value = asRuleValue(ids))} onclose={(why) => why !== 'blur' && onclose?.()} data-testid="filter-choice" />
		{:else if op.arg}
			<div class="dvp-editor-body">
				{#if op.arg === 'date'}<DateRuleValue {rule} {f} {op} kinds={vm.kinds} {onclose} />{:else if op.argChoices}{@render namedPick(op)}{:else}{@render valueField(op)}{/if}
			</div>
		{/if}
	</div>
{:else if f}
	{@const op = opOf(f)}
	{@const rows = rowsOf(f, op)}
	<div class="dvp-card" data-testid="filter-rule" data-rule={rule.id}>
		<div class="dvp-sentence">
			{@render fieldPick(f)}
			{@render opPick(f, op)}
			{#if rows}
				{@const ids = pickedIds(rule.value ?? null)}
				{@const picked = ids.map((id) => rows.find((r) => r.id === id)).filter((r) => !!r)}
				<PanelPick bind:open={valueOpen} multiple items={rows} key={(o) => o.id} label={(o) => o.label} selected={(o) => ids.includes(o.id)} onSelect={(o) => toggle(o.id)} placeholder={op.arg === 'ref' ? 'Find an item' : 'Find an option'} listLabel={op.arg === 'ref' ? 'Items' : 'Options'}>
					{#snippet button({ props })}
						<Button {...props} variant="ghost" size="xs" class="dvp-part" aria-label="Value: {picked.map((r) => r.label).join(', ') || 'Pick…'}" data-testid="filter-choice">
							{#each picked.slice(0, 2) as r (r.id)}<Tag hue={(r.hue ?? 'gray') as Hue} label={r.label} size="sm" />{/each}
							{#if picked.length > 2}<span class="text-muted-foreground">+{picked.length - 2}</span>{/if}
							{#if !picked.length}<span class="text-muted-foreground">Pick…</span>{/if}
						</Button>
					{/snippet}
					{#snippet row(o)}<Tag hue={(o.hue ?? 'gray') as Hue} label={o.label} size="sm" />{#if o.note}<span class="text-caption text-muted-foreground">{o.note}</span>{/if}{/snippet}
				</PanelPick>
			{:else if op.arg === 'date'}
				{@render datePop(f, op)}
			{:else if op.argChoices}
				{@render namedPick(op)}
			{:else if op.arg}
				{@render valueField(op)}
			{/if}
		</div>
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} variant="ghost" size="icon-xs" class={quietIcon} aria-label="Rule options" data-testid="filter-rule-menu"><ParasolIcon name="lucide:ellipsis" class="size-3.5" /></Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="min-w-48">
				<DropdownMenu.Item onSelect={() => duplicateFilter(vm.view, rule.id)}><ParasolIcon name="lucide:copy" />Duplicate</DropdownMenu.Item>
				{#if !grouped}<DropdownMenu.Item onSelect={() => groupFilter(vm.view, rule.id)} data-testid="filter-make-group"><ParasolIcon name="lucide:group" />Turn into a group</DropdownMenu.Item>{/if}
				<DropdownMenu.Item variant="destructive" onSelect={() => removeFilter(vm.view, rule.id)} data-testid="filter-remove"><ParasolIcon name="lucide:trash-2" />Remove</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</div>
{/if}
