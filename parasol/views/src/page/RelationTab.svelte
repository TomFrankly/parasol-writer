<!--
  A relation tab of a page (page/layout.ts): the rows related to the page, as a full data view of
  the related database (its toolbar, its layouts, its cells to edit), the tab's view settings
  shared by every page of the database (TabView). New adds a row already related to the page (the
  view's This Page filter); Link existing picks a row of the database that isn't related yet and relates it.
  A row opened in it shows where the app shows rows (`onopen`), as a database view block's do.
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import { Combobox } from '@parasolui/ui/combobox'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import type { ToasterStore } from '@parasolui/ui/toast'
	import { onDestroy, untrack, type Snippet } from 'svelte'
	import ViewHost from '../ViewHost.svelte'
	import type { DataSource, Field, Value } from '../core/model'
	import type { FieldMenuItem, FormulaEditorFor, ViewModel } from '../view-model.svelte'
	import { MemorySource } from '../sources/memory.svelte'
	import { quiet } from '../parts/button-looks'
	import { TabView } from './tab-view.svelte'
	import type { PageTab } from './layout'

	let {
		tab,
		field,
		self,
		source,
		save,
		onopen,
		toaster,
		fieldMenu,
		formulaEditor,
		lead,
		settingsDocked = true,
		onmodel,
	}: {
		/** The page layout's tab: its id, its relation property, name and icon. */
		tab: PageTab
		/** The tab's relation, on the page's database (two-way). */
		field: Field
		/** The page as related rows refer to it (`kind:id`). */
		self: string
		/** The related database's rows; null while they're on their way. */
		source: DataSource | null
		/** Keeps the tab's view settings for every page; left out, changes stay here. */
		save?: (view: Record<string, unknown>) => void
		/** A row of the tab was opened. */
		onopen?: (row: string) => void
		/** The app's toaster, where a delete says what went with Undo. Without one, the view shows its own toasts. */
		toaster?: ToasterStore
		/** The app's own items in a property's header menu, under Parasol UI's: what to list for the field it gets. */
		fieldMenu?: (field: Field) => FieldMenuItem[]
		/** Draws the formula editor when a property's Edit formula… is chosen, as ViewHost's `formulaEditor`. */
		formulaEditor?: Snippet<[FormulaEditorFor]>
		/** Drawn at the toolbar's start (the page's tabs). */
		lead?: Snippet
		/** False: the view's settings show somewhere else (LayoutTabsBar's popover), not docked beside it. */
		settingsDocked?: boolean
		/** The tab's view model once it's up, and null when it goes (for settings shown elsewhere). */
		onmodel?: (vm: ViewModel | null) => void
	} = $props()

	const rows = $derived(source ?? waiting)
	const tv = new TabView({
		tab: () => tab,
		field: () => field,
		self: () => self,
		// None until the rows are in: nothing is saved for the stand-in's.
		fields: () => source?.fields ?? [],
		save: untrack(() => save) ? (v) => save?.(v) : undefined,
	})
	onDestroy(() => tv.destroy())

	let host = $state<ReturnType<typeof ViewHost>>()
	$effect(() => {
		const vm = host?.model() ?? null
		untrack(() => onmodel?.(vm))
		return () => untrack(() => onmodel?.(null))
	})
	/** The related database's end of the relation: what links a row to this page. */
	const back = $derived(rows.fields.find((f) => f.id === field.reverse?.id))
	const canAdd = $derived(!!source?.addRow && source.can.addRow !== false && !back?.readOnly)
	const canLink = $derived(!!source && source.can.edit !== false && !!back && !back.readOnly)

	const idsOf = (v: Value | undefined): string[] => (Array.isArray(v) ? (v as string[]) : typeof v === 'string' && v ? [v] : [])
	const titleField = $derived(rows.fields.find((f) => f.primary))
	const titleOf = (row: string) => {
		const v = titleField ? rows.cell(row, titleField.id).value : null
		return typeof v === 'string' && v ? v : 'Untitled'
	}
	let linking = $state(false)
	let query = $state('')
	/** The rows not related to this page yet, by title. */
	const unlinked = $derived.by(() => {
		if (!linking || !back) return []
		const q = query.trim().toLowerCase()
		const out: string[] = []
		for (const row of rows.rows) {
			if (idsOf(rows.cell(row, back.id).value).includes(self)) continue
			if (q && !titleOf(row).toLowerCase().includes(q)) continue
			out.push(row)
			if (out.length >= 50) break
		}
		return out
	})
	function link(row: string) {
		if (!back || !source) return
		const s = source
		const f = back
		const add = () => s.write([{ row, field: f.id, value: f.many ? [...idsOf(s.cell(row, f.id).value), self] : self }], `Link ${field.name}`)
		// A long list may be here only in part: the rest of it first, so it isn't written away.
		const wait = s.loadValues?.([{ row, field: f.id }])
		if (wait) wait.then(add, () => host?.model()?.tell('Couldn’t load all of this value, so nothing changed', null))
		else add()
		query = ''
	}
</script>

<div class="dv-relation-tab" data-testid="relation-tab-{tab.id}">
	<ViewHost
		bind:this={host}
		source={rows}
		loading={!source}
		view={tv.view}
		tabs={false}
		rowIn="app"
		filterBar={false}
		viewMin={240}
		{settingsDocked}
		{lead}
		{toaster}
		{fieldMenu}
		{formulaEditor}
		onnew={canAdd ? () => host?.addRow() : undefined}
		end={canLink ? linkButton : undefined}
		onopen={(row) => onopen?.(row)}
	/>
</div>

{#snippet linkButton()}
	<Combobox
		bind:open={linking}
		bind:query
		items={unlinked}
		key={(r) => r}
		label={titleOf}
		search
		searchPlaceholder="Search {field.name}"
		emptyText="Nothing to link"
		listLabel="Rows to link"
		onSelect={link}
		align="end"
	>
		{#snippet trigger({ props })}
			<Button {...props} variant="ghost" size="sm" class={quiet} aria-label="Link existing" data-testid="relation-link" {@attach shellTooltip({ text: `Link an existing row to this page` })}><ParasolIcon name="lucide:link" class="size-4" /><span class="dv-link-label">Link existing</span></Button>
		{/snippet}
	</Combobox>
{/snippet}

<script lang="ts" module>
	/** Stands in while the related rows are on their way. */
	const waiting = new MemorySource([{ id: 'name', name: 'Name', type: 'text', primary: true }], [])
</script>

<style>
	.dv-relation-tab {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		min-width: 0;
	}
	/* The toolbar's own fit hides labels as it narrows; this one goes first. */
	@container (max-width: 520px) {
		.dv-link-label {
			display: none;
		}
	}
</style>
