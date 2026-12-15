<!--
  The notes as a table (View Options › Layout › Table): the kit's DataTable, with Title, Modified,
  Tags and Folder (Folder in All Notes, Bookmarks and a tag, where notes come from many folders).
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
	// Title takes what the pane has left, never less than its minimum; the other columns are capped so
	// a narrow pane keeps the titles readable (past that, the table scrolls sideways).
	const capped = (n: number) => `fit-content(calc(var(--parasol-space-16) * ${n}))`
	const columns = $derived<TableColumn<Row>[]>([
		{ key: 'title', label: 'Title', width: 'minmax(calc(var(--parasol-space-16) * 2.5), 1fr)', compare: kept },
		...(look.hidden.includes('modified') ? [] : [{ key: 'modified', label: 'Modified', width: 'max-content', compare: kept }]),
		...(look.hidden.includes('tags') ? [] : [{ key: 'tags', label: 'Tags', width: capped(1.75) }]),
		...(showPlace && !look.hidden.includes('folder') ? [{ key: 'folder', label: 'Folder', width: capped(2) }] : []),
		...(shownFiles.length ? [{ key: 'kind', label: 'Kind', width: capped(1.75) }, { key: 'size', label: 'Size', align: 'end' as const, width: capped(1.25) }] : []),
	])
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

<div bind:this={box} class="pw-table" data-testid="notes-table">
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
