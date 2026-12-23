<!--
  Edit property (Notion's): one property's settings, the same in a popover (PropertyPopover: a
  column's header menu, a page's property name) and as a page of the view's settings (Customize view
  › Properties › the property). Its name, type and description; what its type has of its own
  (a choice's Sort and options, ChoiceOptions, a number's format, decimal places and unit, a date's
  format and clock, a relation's database, Limit and "Show on <database>", a person's Limit, a
  formula's Edit formula); whether it shows in this view; then Duplicate property and Delete
  property.

  One left edge and one right edge (nitpick qoqxy2dq7l): every label, field box, picker and switch
  starts and ends at the content's edges; the type icon sits inside the name field, so the name's
  box lines up with Description's. Duplicate property and Delete property are
  menu rows: their icons and text start at the same edge, and only their hover fill reaches past it
  (by --dvpe-bleed, less than the popover's and the settings panel's padding), so nothing is wider
  than the space it's in and nothing scrolls sideways.

  Every change goes straight to the source, through its optional methods (updateField, setType,
  setFormula, relationTargets, setReverse, duplicateField, removeField): a source without one
  hides that control, so it works on any source. Delete property goes through vm.deleteProperty:
  at once with Undo where the source can undo it (rule 97), else PropertyPopover's dialog asks.
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import { Switch } from '@parasolui/ui/switch'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { IconName } from '@parasolui/ui/icon'
	import { SettingRow } from '@parasolui/ui/desktop'
	import { isUnlisted, sortOptions, type DateFormat, type OptionSort, type Field, type NumberFormat, type RelationTarget, type TimeFormat } from '../core/model'
	import { UNIT_GROUPS, unitPatch } from '../core/units'
	import type { ViewModel } from '../view-model.svelte'
	import { isChoice, type AddChoice } from './field-ui'
	import { panelField } from './button-looks'
	import PanelPick from '../toolbar/PanelPick.svelte'
	import ChoiceOptions from './ChoiceOptions.svelte'

	let {
		vm,
		field: fieldId,
		ondone,
	}: {
		vm: ViewModel
		/** The property's id. */
		field: string
		/** The property is gone (deleted) or the editor hands over to another (Edit formula, Edit options): close it. */
		ondone?: () => void
	} = $props()

	const s = $derived(vm.source)
	const f = $derived(vm.field(fieldId))
	const can = $derived(!!s.can.editFields && !!s.updateField)
	/** A formula property: only shows its formula (no typed values). */
	const isFormula = $derived(!!f && f.formula !== undefined && !!f.readOnly)
	const isPerson = $derived(!!f && f.type === 'ref' && f.refKinds?.length === 1 && f.refKinds[0] === 'person')
	const isRelation = $derived(!!f && f.type === 'ref' && !isPerson)
	const targets = $derived<RelationTarget[]>(isRelation ? (s.relationTargets?.() ?? []) : [])
	const target = $derived(f?.refKinds?.length === 1 ? targets.find((t) => t.kind === f.refKinds![0]) : undefined)
	const self = $derived(targets.find((t) => t.self))

	// The name field follows the property unless it's being typed in.
	let name = $state('')
	let typing = false
	$effect(() => {
		const n = f?.name ?? ''
		if (!typing) name = n
	})
	function commitName() {
		typing = false
		const n = name.trim()
		if (f && n && n !== f.name) s.updateField?.(f.id, { name: n })
		else name = f?.name ?? ''
	}
	let description = $state('')
	let typingDesc = false
	$effect(() => {
		const d = f?.description ?? ''
		if (!typingDesc) description = d
	})
	function commitDescription() {
		typingDesc = false
		const d = description.trim()
		if (f && d !== (f.description ?? '')) s.updateField?.(f.id, { description: d || undefined })
	}

	// Type: the kit's list (Parasol UI's types, then the app's kinds). A formula property shows as Formula
	// and can be changed back to any other type (it then holds typed values again).
	const FORMULA_KEY = 'formula'
	const formulaChoice = $derived(vm.addChoices.find((c) => c.kind?.id === FORMULA_KEY))
	const typeLabel = $derived(f ? (isFormula ? (formulaChoice?.label ?? 'Formula') : vm.typeOf(f).label) : '')
	const typeIcon = $derived<IconName>(f ? (isFormula ? (formulaChoice?.icon ?? 'lucide:sigma') : vm.icon({ ...f, computed: undefined })) : 'lucide:type')
	const typeIs = (c: AddChoice) => (!f ? false : isFormula ? c.kind?.id === FORMULA_KEY : c.kind?.id !== FORMULA_KEY && isChoice(c, f, vm.kinds))
	function pickType(c: AddChoice) {
		if (!f || typeIs(c)) return
		if (isFormula && c.kind?.id !== FORMULA_KEY) {
			// Back from a formula: the formula goes, then the type is set (in one step where the source has them).
			const run = () => {
				s.setFormula?.(f.id, undefined)
				if (c.kind || c.type !== 'text') vm.setType(f.id, c)
			}
			if (s.transact) s.transact('Change type', run)
			else run()
			return
		}
		vm.setType(f.id, c)
	}
	const canType = $derived(!!f && can && !f.primary && (!f.readOnly || isFormula) && !f.computed && !f.pageCover && !f.pageIcon && !isUnlisted(f))

	// Options (choice, multi): ChoiceOptions has them all; Sort keeps them in order (Manual, A → Z, Z → A).
	const hasOptions = $derived(!!f && can && (f.type === 'choice' || f.type === 'multi') && !isFormula)
	const SORTS: { id: OptionSort; label: string }[] = [
		{ id: 'manual', label: 'Manual' },
		{ id: 'alphabetical', label: 'A → Z' },
		{ id: 'reverse', label: 'Z → A' },
	]
	function setSort(sort: OptionSort) {
		if (!f || sort === (f.optionSort ?? 'manual')) return
		s.updateField?.(f.id, { optionSort: sort === 'manual' ? undefined : sort, options: sortOptions(f.options ?? [], sort) })
	}

	// Number: format, decimal places, unit.
	type Pick<T> = { id: T; label: string }
	const NUMBER_FORMATS: Pick<NumberFormat>[] = [
		{ id: 'commas', label: 'Number with commas' },
		{ id: 'plain', label: 'Number' },
	]
	const DECIMALS: Pick<string>[] = [{ id: '', label: 'Default' }, ...[0, 1, 2, 3, 4].map((n) => ({ id: String(n), label: n === 0 ? '0 (1)' : `${n} (1.${'0'.repeat(n)})` }))]
	const UNITS: Pick<string>[] = [{ id: '', label: 'None' }, ...UNIT_GROUPS.flatMap((g) => g.units.map((u) => ({ id: u, label: u })))]
	let customUnit = $state('')
	$effect(() => {
		customUnit = f?.unit && !UNITS.some((u) => u.id === f.unit) ? f.unit : ''
	})

	// Date: format and clock.
	const DATE_FORMATS: Pick<DateFormat>[] = [
		{ id: 'full', label: 'Full date' },
		{ id: 'hide-year', label: 'Full date, hide this year' },
		{ id: 'mdy', label: 'Month/Day/Year' },
		{ id: 'dmy', label: 'Day/Month/Year' },
		{ id: 'ymd', label: 'Year/Month/Day' },
		{ id: 'relative', label: 'Relative' },
	]
	const TIME_FORMATS: Pick<'' | TimeFormat>[] = [
		{ id: '', label: 'Default' },
		{ id: '12h', label: '12 hour' },
		{ id: '24h', label: '24 hour' },
	]

	// Relation and person: Limit; a relation's database and its other side.
	const LIMITS = $derived<Pick<'one' | 'many'>[]>([
		{ id: 'one', label: isPerson ? '1 person' : '1 page' },
		{ id: 'many', label: 'No limit' },
	])
	function pickTarget(t: RelationTarget) {
		if (!f || f.refKinds?.length === 1 && f.refKinds[0] === t.kind) return
		s.updateField?.(f.id, { refKinds: [t.kind] })
	}
	/** The other side's name: what it's called now, or what turning it on would call it. */
	let reverseName = $state('')
	let typingReverse = false
	$effect(() => {
		const n = f?.reverse?.name ?? self?.name ?? ''
		if (!typingReverse) reverseName = n
	})
	function setTwoWay(on: boolean) {
		if (!f) return
		s.setReverse?.(f.id, on ? { name: reverseName.trim() || self?.name || f.name } : null)
	}
	function commitReverseName() {
		typingReverse = false
		const n = reverseName.trim()
		if (f?.reverse && n && n !== f.reverse.name) s.setReverse?.(f.id, { name: n })
		else reverseName = f?.reverse?.name ?? self?.name ?? ''
	}
	const reverseDbName = $derived(target?.name ?? f?.reverse?.db ?? 'the related database')

	// Duplicate and Delete.
	function duplicate() {
		if (!f || !s.duplicateField) return
		const id = s.duplicateField(f.id)
		if (id) vm.tell(`Duplicated ${f.name}`)
	}
	function remove() {
		if (!f) return
		// Gone at once (with Undo) closes the editor; a question leaves it open behind the dialog.
		if (vm.deleteProperty(f.id)) ondone?.()
	}
</script>

{#if f}
	<div class="dvpe" data-testid="property-editor" data-field={f.id}>
		<div class="dvpe-name">
			<ParasolIcon name={typeIcon} class="dvpe-name-icon size-4 text-muted-foreground" />
			<Input
				bind:value={name}
				class="{panelField} dvpe-name-field min-w-0"
				aria-label="{vm.words.Property} name"
				placeholder="Name"
				disabled={!can}
				oninput={() => (typing = true)}
				onblur={commitName}
				onkeydown={(e) => {
					if (e.key === 'Enter') (e.preventDefault(), commitName())
				}}
				data-testid="prop-name"
			/>
		</div>

		{#if canType}
			<SettingRow size="sm" label="Type">
				<PanelPick items={vm.addChoices} key={(c: AddChoice) => c.key} label={(c: AddChoice) => c.label} icon={(c: AddChoice) => c.icon} selected={typeIs} onSelect={pickType} search={false} listLabel="{vm.words.Property} types" align="end" name="Type" value={typeLabel} valueIcon={typeIcon} testid="prop-type" itemTestid={(c: AddChoice) => `prop-type-${c.kind ? `kind-${c.kind.id}` : c.type}`} />
			</SettingRow>
		{:else}
			<SettingRow size="sm" label="Type"><span class="dvpe-value"><ParasolIcon name={typeIcon} class="size-3.5" />{typeLabel}</span></SettingRow>
		{/if}
		{#if hasOptions}
			<SettingRow size="sm" label="Sort">
				<PanelPick items={SORTS} key={(o: Pick<OptionSort>) => o.id} label={(o: Pick<OptionSort>) => o.label} selected={(o: Pick<OptionSort>) => o.id === (f.optionSort ?? 'manual')} onSelect={(o: Pick<OptionSort>) => setSort(o.id)} search={false} listLabel="Sort options" align="end" name="Sort" value={SORTS.find((o) => o.id === (f.optionSort ?? 'manual'))!.label} testid="prop-option-sort" itemTestid={(o: Pick<OptionSort>) => `prop-option-sort-${o.id}`} />
			</SettingRow>
		{/if}

		{#if can}
			<div class="dvpe-block dvpe-section">
				<label class="dvpe-label" for="dvpe-desc-{f.id}">Description</label>
				<Input
					id="dvpe-desc-{f.id}"
					bind:value={description}
					class={panelField}
					placeholder="Describe this {vm.words.property}’s purpose"
					oninput={() => (typingDesc = true)}
					onblur={commitDescription}
					onkeydown={(e) => {
						if (e.key === 'Enter') (e.preventDefault(), commitDescription())
					}}
					data-testid="prop-description"
				/>
			</div>
		{/if}

		{#if hasOptions}
			<div class="dvpe-block dvpe-section">
				<div class="dvpe-label">Options</div>
				<ChoiceOptions {vm} field={f} />
			</div>
		{/if}

		<div class="dvpe-section dvpe-settings">
		{#if can && f.type === 'number' && !isFormula}
			<SettingRow size="sm" label="Number format">
				<PanelPick items={NUMBER_FORMATS} key={(o: Pick<NumberFormat>) => o.id} label={(o: Pick<NumberFormat>) => o.label} selected={(o: Pick<NumberFormat>) => o.id === (f.numberFormat ?? 'commas')} onSelect={(o: Pick<NumberFormat>) => s.updateField?.(f.id, { numberFormat: o.id === 'commas' ? undefined : o.id })} search={false} listLabel="Number format" align="end" name="Number format" value={NUMBER_FORMATS.find((o) => o.id === (f.numberFormat ?? 'commas'))!.label} testid="prop-number-format" itemTestid={(o: Pick<NumberFormat>) => `prop-number-format-${o.id}`} />
			</SettingRow>
			<SettingRow size="sm" label="Decimal places">
				<PanelPick items={DECIMALS} key={(o: Pick<string>) => o.id} label={(o: Pick<string>) => o.label} selected={(o: Pick<string>) => o.id === (f.decimals === undefined ? '' : String(f.decimals))} onSelect={(o: Pick<string>) => s.updateField?.(f.id, { decimals: o.id === '' ? undefined : Number(o.id) })} search={false} listLabel="Decimal places" align="end" name="Decimal places" value={f.decimals === undefined ? 'Default' : String(f.decimals)} testid="prop-decimals" itemTestid={(o: Pick<string>) => `prop-decimals-${o.id || 'default'}`} />
			</SettingRow>
			<SettingRow size="sm" label="Unit">
				<PanelPick items={UNITS} key={(o: Pick<string>) => o.id} label={(o: Pick<string>) => o.label} selected={(o: Pick<string>) => o.id === (f.unit ?? '')} onSelect={(o: Pick<string>) => s.updateField?.(f.id, unitPatch(o.id || undefined))} listLabel="Unit" placeholder="Find a unit" align="end" name="Unit" value={f.unit ?? 'None'} testid="prop-unit" itemTestid={(o: Pick<string>) => `prop-unit-${o.id || 'none'}`} />
			</SettingRow>
			<SettingRow size="sm" label="Custom unit">
				<Input bind:value={customUnit} class="{panelField} w-24" placeholder="km, pts" aria-label="Custom unit" onchange={() => s.updateField?.(f.id, unitPatch(customUnit || undefined))} data-testid="prop-unit-custom" />
			</SettingRow>
		{/if}

		{#if can && f.type === 'date' && !isFormula}
			<SettingRow size="sm" label="Date format">
				<PanelPick items={DATE_FORMATS} key={(o: Pick<DateFormat>) => o.id} label={(o: Pick<DateFormat>) => o.label} selected={(o: Pick<DateFormat>) => o.id === (f.dateFormat ?? 'full')} onSelect={(o: Pick<DateFormat>) => s.updateField?.(f.id, { dateFormat: o.id === 'full' ? undefined : o.id })} search={false} listLabel="Date format" align="end" name="Date format" value={DATE_FORMATS.find((o) => o.id === (f.dateFormat ?? 'full'))!.label} testid="prop-date-format" itemTestid={(o: Pick<DateFormat>) => `prop-date-format-${o.id}`} />
			</SettingRow>
			<SettingRow size="sm" label="Time format">
				<PanelPick items={TIME_FORMATS} key={(o: Pick<'' | TimeFormat>) => o.id} label={(o: Pick<'' | TimeFormat>) => o.label} selected={(o: Pick<'' | TimeFormat>) => o.id === (f.timeFormat ?? '')} onSelect={(o: Pick<'' | TimeFormat>) => s.updateField?.(f.id, { timeFormat: o.id || undefined })} search={false} listLabel="Time format" align="end" name="Time format" value={TIME_FORMATS.find((o) => o.id === (f.timeFormat ?? ''))!.label} testid="prop-time-format" itemTestid={(o: Pick<'' | TimeFormat>) => `prop-time-format-${o.id || 'default'}`} />
			</SettingRow>
		{/if}

		{#if can && isRelation}
			<SettingRow size="sm" label="Related to">
				{#if s.relationTargets && targets.length}
					<PanelPick items={targets} key={(t: RelationTarget) => t.kind} label={(t: RelationTarget) => t.name} icon={(t: RelationTarget) => (t.icon as IconName | undefined) ?? 'lucide:database'} selected={(t: RelationTarget) => t.kind === target?.kind} onSelect={pickTarget} placeholder="Find a database" search={targets.length > 8} listLabel="Related to" align="end" name="Related to" value={target?.name ?? 'Any'} testid="prop-related" itemTestid={(t: RelationTarget) => `prop-related-${t.kind}`} />
				{:else}
					<span class="dvpe-value">{target?.name ?? f.refKinds?.join(', ') ?? 'Any'}</span>
				{/if}
			</SettingRow>
		{/if}
		{#if can && f.type === 'ref'}
			<SettingRow size="sm" label="Limit">
				<PanelPick items={LIMITS} key={(o: Pick<'one' | 'many'>) => o.id} label={(o: Pick<'one' | 'many'>) => o.label} selected={(o: Pick<'one' | 'many'>) => o.id === (f.many ? 'many' : 'one')} onSelect={(o: Pick<'one' | 'many'>) => vm.setLimit(f.id, o.id === 'many')} search={false} listLabel="Limit" align="end" name="Limit" value={f.many ? 'No limit' : LIMITS[0].label} testid="prop-limit" itemTestid={(o: Pick<'one' | 'many'>) => `prop-limit-${o.id}`} />
			</SettingRow>
		{/if}
		{#if can && isRelation && s.setReverse && (target || f.reverse)}
			<SettingRow size="sm" label="Show on {reverseDbName}">
				<Switch checked={!!f.reverse} onCheckedChange={setTwoWay} aria-label="Show on {reverseDbName}" data-testid="prop-two-way" />
			</SettingRow>
			{#if f.reverse}
				<div class="dvpe-block">
					<label class="dvpe-label" for="dvpe-rev-{f.id}">Name on {reverseDbName}</label>
					<Input
						id="dvpe-rev-{f.id}"
						bind:value={reverseName}
						class={panelField}
						oninput={() => (typingReverse = true)}
						onblur={commitReverseName}
						onkeydown={(e) => {
							if (e.key === 'Enter') (e.preventDefault(), commitReverseName())
						}}
						data-testid="prop-reverse-name"
					/>
				</div>
			{/if}
		{/if}

		{#if can && isFormula && s.setFormula}
			<Button variant="outline" size="sm" class="self-start" onclick={() => ((vm.formulaFor = f.id), ondone?.())} data-testid="prop-edit-formula"><ParasolIcon name="lucide:braces" class="size-3.5" />{vm.formulaLabel(f)}</Button>
		{/if}

		</div>

		{#if can && ((s.duplicateField && !f.primary) || (s.removeField && !f.primary))}
			<div class="dvpe-actions">
				{#if s.duplicateField && !f.primary}
					<button type="button" class="dvpe-row parasol-focus-inset" onclick={duplicate} data-testid="prop-duplicate"><ParasolIcon name="lucide:copy-plus" />Duplicate {vm.words.property}</button>
				{/if}
				{#if s.removeField && !f.primary}
					<button type="button" class="dvpe-row dvpe-danger parasol-focus-inset" onclick={remove} data-testid="prop-delete"><ParasolIcon name="lucide:trash-2" />Delete {vm.words.property}</button>
				{/if}
			</div>
		{/if}
	</div>

{/if}

<style>
	.dvpe {
		/* How far a menu row's hover fill reaches past the content edge: a menu row's own padding,
		   inside the popover's (p-2.5) and the settings panel's padding alike. */
		--dvpe-bleed: var(--parasol-menu-item-px, var(--parasol-space-1-5));
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
		min-width: 0;
	}
	/* The type icon inside the name field, at the field's own text inset, so the box starts at the edge. */
	.dvpe-name {
		position: relative;
		display: flex;
		align-items: center;
		min-width: 0;
		padding-bottom: var(--parasol-space-1);
	}
	.dvpe-name :global(.dvpe-name-icon) {
		position: absolute;
		inset-inline-start: var(--parasol-space-2);
		top: calc(50% - var(--parasol-space-0-5));
		translate: 0 -50%;
		pointer-events: none;
	}
	.dvpe-name :global(.dvpe-name-field) {
		padding-inline-start: calc(var(--parasol-space-2) + var(--parasol-space-4) + var(--parasol-space-1-5));
	}
	.dvpe-block {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-1);
		padding: var(--parasol-space-1) 0;
	}
	.dvpe-label {
		color: var(--muted-foreground);
		font-size: var(--parasol-type-caption);
	}
	.dvpe-value {
		display: inline-flex;
		align-items: center;
		gap: var(--parasol-space-1-5);
		color: var(--muted-foreground);
	}
	/* A setting's name takes the room it needs, not a fixed 8em, so a long value ("Number with
	   commas") stays on the name's line in a popover this narrow; a name and value too wide for one
	   line still put the value under it. */
	.dvpe :global(.parasol-setting-text) {
		flex-basis: auto;
	}
	/* Sections (the name and type, Description, Options, a type's own settings, the actions) are
	   split by a hairline, so the panel reads as a few groups rather than one long column. */
	.dvpe-section,
	.dvpe-actions {
		padding-top: var(--parasol-space-2);
		border-top: 1px solid var(--border);
	}
	.dvpe-settings {
		display: flex;
		flex-direction: column;
	}
	.dvpe-settings:not(:has(> *)) {
		display: none;
	}
	.dvpe-actions {
		display: flex;
		flex-direction: column;
	}
	/* Type and Sort sit close, as one group of settings: a menu-row height, not a settings page's. */
	.dvpe :global(.parasol-setting[data-size='sm']) {
		min-height: var(--parasol-space-8);
	}
	/* A menu row (the kit's menu item sizes): icon and text at the content edge, its hover fill
	   reaching --dvpe-bleed past it on both sides. */
	.dvpe-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: var(--parasol-menu-item-gap, var(--parasol-space-2));
		width: calc(100% + 2 * var(--dvpe-bleed));
		min-height: var(--parasol-menu-item-h, var(--parasol-space-7));
		margin-inline: calc(-1 * var(--dvpe-bleed));
		padding: 0 var(--dvpe-bleed);
		border: 0;
		border-radius: var(--parasol-menu-item-radius, var(--parasol-radius-6));
		background: transparent;
		color: var(--muted-foreground);
		font: inherit;
		text-align: start;
		cursor: pointer;
	}
	.dvpe-row :global(svg) {
		flex: none;
		width: var(--parasol-menu-icon, var(--parasol-space-3-5));
		height: var(--parasol-menu-icon, var(--parasol-space-3-5));
	}
	@media (hover: hover) {
		.dvpe-row:hover {
			background: var(--parasol-tint-hover);
			color: var(--foreground);
		}
	}
	@media (hover: hover) {
		.dvpe-row.dvpe-danger:hover {
			color: var(--destructive-text);
		}
	}
</style>
