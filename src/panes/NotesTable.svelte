<!--
  The notes as a table (View Options › Layout › Table): the kit's DataTable, with Title, Modified,
  Created, Tags and Folder (Folder in All Notes, Bookmarks and a tag, where notes come from many folders).
  View Options hides columns. A click on Title's or Modified's header sorts the folder through its
  own sort (NoteSort), so the Sort button and its panel say the same: A → Z, Z → A, then Manual.
  The folder's attachments follow the notes, after a heading row, with their Kind and Size.

  It works as the list does: a click picks a note (it opens in the active tab), ↑ ↓ move, ↵ opens,
  a right-click or the ⋯ opens the note's menu, and a row drags onto a sidebar folder. ⌘-click and
  a middle-click are NotesPane's (they find the row by `data-note-id`).
-->
<script lang="ts">
	import { tick, type Snippet } from 'svelte'
	import { DataTable, moveSelection, shellTooltip, type TableColumn, type TableSort } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import type { ContextMenuOpen } from '@parasolui/ui/context-menu'
	import { CellValue } from '@parasolui/views'
	import type { Note } from '../lib/workspace/workspace.svelte'
	import type { NoteTags } from '../lib/workspace/note-tags.svelte'
	import type { NoteSort } from '../lib/workspace/note-sort.svelte'
	import { HEADING_KEY, KIND_ICON, fileSize, kindLabel, type Attachment } from '../lib/workspace/attachments.svelte'
	import type { TableLook } from '../lib/workspace/list-look.svelte'
	import { shortDate } from '../lib/dates'

	let {
		notes,
		shownFiles,
		tags,
		sorter,
		look,
		selected,
		placeOf,
		showPlace,
		autoselect,
		loading,
		onselect,
		onopen,
		onmenu,
		ondragstart,
		ondragend,
		empty,
	}: {
		notes: Note[]
		/** The folder's attachments shown after the notes. */
		shownFiles: Attachment[]
		tags: NoteTags
		/** The folder's sort: a header click sets it. */
		sorter: NoteSort
		look: TableLook
		/** The open note's (or attachment's) id. */
		selected: string | null
		placeOf: (folder: string) => string
		/** The notes come from many folders (All Notes, Bookmarks, a tag): the Folder column can show. */
		showPlace: boolean
		autoselect: boolean
		loading: boolean
		onselect: (id: string) => void
		/** ↵ or a double-click on a note's row. */
		onopen: (id: string) => void
		onmenu: (at: ContextMenuOpen) => void
		ondragstart: (e: DragEvent, n: Note) => void
		ondragend: () => void
		empty: Snippet
	} = $props()

	type Row = { key: string; note?: Note; file?: Attachment }
	const rows = $derived<Row[]>([...notes.map((n) => ({ key: n.id, note: n })), ...(shownFiles.length ? [{ key: HEADING_KEY }, ...shownFiles.map((f) => ({ key: f.id, file: f }))] : [])])
	const keys = $derived(rows.map((r) => r.key))
	// The rows come in NoteSort's order; a header's `compare` only makes it a sort button (DataTable keeps the order it's given).
	const kept = () => 0
	/**
	 * The columns' widths. DataTable gives intrinsic tracks (`fit-content`, `max-content`) their room
	 * before a `1fr` track gets any, so in a narrow pane Title would shrink to its minimum while the
	 * others kept theirs. Here Title and the text columns all share the room as `fr` tracks (Title
	 * three shares, each other one), each with a minimum, so Title takes most of it and is the last
	 * to give way. Dates are short and never cut, so they keep their own width.
	 *
	 * In a pane too narrow for every column at its minimum, the columns least needed go first, as
	 * Finder drops them: Kind, Size, Tags, Folder, Created, then Modified. `min` is each one's
	 * track's minimum in --parasol-space-16 (4rem) steps, its cell's padding included: room for a
	 * date like "Wednesday", or a tag chip in the last column beside the table's gutter.
	 */
	const unit = (n: number) => `calc(var(--parasol-space-16) * ${n})`
	type Col = TableColumn<Row> & { min: number; drop: number }
	const TITLE_MIN = 2
	const date = (key: 'modified' | 'created', label: string): Col => ({ key, label, width: 'max-content', compare: kept, min: 1.5, drop: key === 'created' ? 5 : 6 })
	const text = (key: string, label: string, min: number, drop: number): Col => ({ key, label, width: `minmax(${unit(min)}, 1fr)`, min, drop })
	const wanted = $derived<Col[]>([
		...(look.hidden.includes('modified') ? [] : [date('modified', 'Modified')]),
		...(look.hidden.includes('created') ? [] : [date('created', 'Created')]),
		...(look.hidden.includes('tags') ? [] : [text('tags', 'Tags', 1.625, 3)]),
		...(showPlace && !look.hidden.includes('folder') ? [text('folder', 'Folder', 1.625, 4)] : []),
		...(shownFiles.length ? [text('kind', 'Kind', 1.5, 1), { ...text('size', 'Size', 1.25, 2), align: 'end' as const }] : []),
	])
	/** The pane's width, 4rem, and what the table's side gutter adds to a cell's padding, in pixels (probes'), to fit the columns to. */
	let paneWidth = $state(0)
	let step = $state(0)
	let edge = $state(0)
	/** The columns that fit at their minimums beside Title's, dropping the least needed first. */
	const fitting = $derived.by(() => {
		if (!paneWidth || !step) return wanted
		// The first and last cells pad to the table's gutter (--parasol-gutter), more than a cell's own.
		const room = (paneWidth - 2 * edge) / step
		const kept: Col[] = [...wanted]
		const need = () => TITLE_MIN + kept.reduce((sum, c) => sum + c.min, 0)
		while (kept.length && need() > room) kept.splice(kept.indexOf(kept.reduce((a, b) => (b.drop < a.drop ? b : a))), 1)
		return kept
	})
	const columns = $derived<TableColumn<Row>[]>([{ key: 'title', label: 'Title', width: `minmax(${unit(TITLE_MIN)}, 3fr)`, compare: kept }, ...fitting.map(({ min: _m, drop: _d, ...c }) => c)])
	/** The header's sort is the folder's first sort; a click on a header sorts by it alone (none: Manual). */
	const sort = $derived<TableSort>(sorter.vm.view.sorts[0] ? { key: sorter.vm.view.sorts[0].field, dir: sorter.vm.view.sorts[0].dir } : null)
	function setSort(next: TableSort) {
		sorter.vm.view.sorts = next ? [{ field: next.key, dir: next.dir }] : []
	}

	let box = $state<HTMLElement | null>(null)
	// With nothing open, the first note opens (as the list's autoSelect).
	$effect(() => {
		if (autoselect && !loading && selected === null && notes[0]) onselect(notes[0].id)
	})
	/** A row picked: the heading passes the pick on, as the list's does. */
	function pick(key: string | null) {
		if (key) onselect(key)
	}
	// The picked row stays in view when it's picked from elsewhere (the table scrolls to it on its own keys).
	$effect(() => {
		const id = selected
		if (!id || !box) return
		void tick().then(() => box?.querySelector(`[data-key="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }))
	})

	/** A key from the search field: ↑ ↓ move, ↵ opens. True when it used it. */
	export function keydown(e: KeyboardEvent): boolean {
		if (e.metaKey || e.ctrlKey || e.altKey || !keys.length) return false
		if (e.key === 'Enter' && selected && notes.some((n) => n.id === selected)) {
			e.preventDefault()
			onopen(selected)
			return true
		}
		if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return false
		const next = moveSelection(keys, selected, e.key)
		if (next === undefined) return false
		e.preventDefault()
		onselect(next)
		return true
	}
	export function focus() {
		box?.querySelector<HTMLElement>('.parasol-table')?.focus({ preventScroll: true })
	}
	function menuFrom(e: MouseEvent, id: string) {
		e.stopPropagation()
		const b = e.currentTarget as HTMLElement
		onmenu({ at: b, value: id, opener: b })
	}
	const rowProps = (r: Row): Record<string, unknown> =>
		r.note
			? {
					'data-key': r.key,
					'data-note-id': r.key,
					'data-testid': 'note-row',
					draggable: 'true',
					ondragstart: (e: DragEvent) => ondragstart(e, r.note!),
					ondragend,
					oncontextmenu: (e: MouseEvent) => {
						e.preventDefault()
						onmenu({ at: { x: e.clientX, y: e.clientY }, value: r.key })
					},
				}
			: { 'data-key': r.key, 'data-heading': r.file ? undefined : '', 'data-file-id': r.file?.id, 'data-testid': r.file ? 'attachment-row' : 'attachments-heading' }
</script>

<div bind:this={box} class="pw-table" bind:clientWidth={paneWidth} data-columns={columns.map((c) => c.key).join(' ')} data-testid="notes-table">
	<div class="pw-table-probe" aria-hidden="true" bind:clientWidth={step}></div>
	<div class="pw-table-probe pw-table-gutter" aria-hidden="true" bind:clientWidth={edge}></div>
	<DataTable {columns} {rows} key={(r) => r.key} bind:selected={() => selected, pick} bind:sort={() => sort, setSort} {loading} label="Notes" onopen={(r) => r.note && onopen(r.key)} {rowProps} {empty}>
		{#snippet cell(r, c)}
			{#if r.note}
				{@const n = r.note}
				{#if c.key === 'title'}
					<span class="pw-cell-title">
						<span class="pw-cell-text">{n.title || 'Untitled'}</span>
						<span class="pw-row-action">
							<Button variant="ghost" size="icon-xs" tabindex={-1} aria-label="Note menu" onclick={(e: MouseEvent) => menuFrom(e, n.id)} data-testid="note-row-menu" {@attach shellTooltip('More')}>
								<ParasolIcon name="lucide:ellipsis" class="size-4" />
							</Button>
						</span>
					</span>
				{:else if c.key === 'modified'}
					<span class="pw-cell-text pw-cell-muted">{n.modified ? shortDate(n.modified) : ''}</span>
				{:else if c.key === 'created'}
					<span class="pw-cell-text pw-cell-muted" data-testid="note-created">{n.created ? shortDate(n.created) : ''}</span>
				{:else if c.key === 'tags'}
					{#if n.tags.length}<CellValue field={tags.field} value={tags.of(n.id)} wrap={false} />{/if}
				{:else if c.key === 'folder'}
					<span class="pw-cell-text pw-cell-muted">{placeOf(n.folder)}</span>
				{/if}
			{:else if r.file}
				{@const f = r.file}
				{#if c.key === 'title'}
					<span class="pw-cell-title"><ParasolIcon name={KIND_ICON[f.kind]} class="pw-cell-muted size-4 flex-none" /><span class="pw-cell-text">{f.name}</span></span>
				{:else if c.key === 'modified'}
					<span class="pw-cell-text pw-cell-muted">{f.modified ? shortDate(f.modified) : ''}</span>
				{:else if c.key === 'kind'}
					<span class="pw-cell-text pw-cell-muted">{kindLabel(f)}</span>
				{:else if c.key === 'size'}
					<span class="pw-cell-text pw-cell-muted">{fileSize(f.size)}</span>
				{/if}
			{:else if c.key === 'title'}
				<span class="pw-cell-head">Attachments <span class="pw-cell-muted">{shownFiles.length}</span></span>
			{/if}
		{/snippet}
	</DataTable>
</div>

<style>
	.pw-table {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
	}
	/* Measure 4rem (--parasol-space-16) and the gutter's extra padding (DataTable's cells pad by half
	   the inset, its first and last by the gutter) in pixels for the columns' fit; out of flow. */
	.pw-table-probe {
		position: absolute;
		visibility: hidden;
		pointer-events: none;
		width: var(--parasol-space-16);
		height: 0;
	}
	.pw-table-gutter {
		width: calc(var(--parasol-gutter) - var(--parasol-inset) / 2);
	}
	.pw-cell-title {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1-5);
		width: 100%;
		min-width: 0;
	}
	.pw-cell-title > .pw-cell-text {
		flex: 1;
	}
	.pw-cell-text {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.pw-cell-muted,
	.pw-cell-title :global(.pw-cell-muted) {
		color: var(--muted-foreground);
	}
	.pw-cell-head {
		white-space: nowrap;
		font-size: var(--parasol-type-caption);
		font-weight: var(--parasol-font-weight-semibold);
	}
	/* The heading row picks nothing on its own (the pick passes on) and takes no hover. */
	.pw-table :global(.parasol-table-row[data-heading]) {
		background: none;
		box-shadow: inset 0 -1px 0 var(--border-subtle);
	}
	/* The ⋯ at the title's end, while the pointer is on the row or its menu is open. */
	.pw-row-action {
		display: flex;
		flex: none;
		opacity: 0;
	}
	.pw-table :global(.parasol-table-row:is(:hover, :focus-within, :has([data-state="open"])) .pw-row-action) {
		opacity: 1;
	}
</style>
