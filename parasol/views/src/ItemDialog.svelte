<!--
  A row opened in a modal over the view (ViewHost's `rowIn="modal"`): a Quick Look for a gallery
  or a media view, where the picture matters as much as the data.

  - Two columns when there's room (the picture | a 320px column of the row's properties), one above
    the other on a narrow screen. A row with no picture (the view's gallery cover) is the properties alone.
  - The picture: contained on a muted backdrop, round previous and next buttons at its sides, and a
    toolbar centred on its bottom edge that shows on hover or focus (always, on a touch screen):
    Copy image, Download, and for a picture on the web, Copy image address and Open in a new tab.
  - The properties: the kit's DetailFields with CellValue, edited in place as on the row's page;
    calculated ones after them, muted. The footer says where the row is ("2 of 175") and opens it
    as a page. A row's untyped data (ViewHost's `rowData`, JSON from an API say) follows under
    Data, each value drawn as what it is: tags, links, numbers, Yes/No (parts/details.ts).
  - Keys: ← → step through the view's rows, Space closes (as Quick Look does), Esc closes. A click
    on the scrim closes it; a click anywhere in it doesn't (design rule 89, the kit Dialog).
-->
<script lang="ts">
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import * as Dialog from '@parasolui/ui/dialog'
	import { webHref } from '@parasolui/ui/value'
	import { announce } from '@parasolui/ui/a11y'
	import { DetailFields, shellTooltip, type DetailField } from '@parasolui/ui/desktop'
	import { isOverride, type Field, type Value } from './core/model'
	import { copyValueText } from './core/commands'
	import type { ViewModel } from './view-model.svelte'
	import CellEditor from './parts/CellEditor.svelte'
	import CellValue from './parts/CellValue.svelte'
	import { coverOf } from './parts/items'
	import { details, type Detail } from './parts/details'
	import DetailValue from './parts/DetailValue.svelte'

	let { vm, id, data }: {
		/** The view's model: the row's fields and values, and its place among the view's rows. */
		vm: ViewModel
		/** The row shown. */
		id: string
		/** The row's untyped data, shown under its properties less the fields it already shows. */
		data?: unknown
	} = $props()

	const at = $derived(vm.position(id))
	const title = $derived(vm.title(id))
	const pic = $derived(coverOf(vm, id))
	/** A picture on the web (not one the app made or holds): it can be copied as an address and opened on its own. */
	const webPic = $derived(pic ? webHref(pic) : null)
	const fields = $derived(vm.source.fields.filter((f) => !f.primary && !f.computed))
	const calculated = $derived(vm.source.fields.filter((f) => !f.primary && f.computed))
	const LIVE = new Set(['checkbox', 'url', 'email', 'phone', 'ref'])
	const empty = (v: unknown) => v == null || v === '' || (Array.isArray(v) && !v.length)
	const propsOf = (list: Field[]) =>
		list.map((f) => {
			const data = vm.cell(id, f.id)
			const none = empty(data.value)
			const own = !!vm.kind(f)?.live
			const live = own || (LIVE.has(f.type) && !none)
			return { key: f.id, label: f.name, icon: vm.icon(f), testid: `dialog-prop-${f.id}`, live, editable: !f.readOnly && !f.computed && f.type !== 'image' && !(live && f.type === 'checkbox' && !own), marked: isOverride(data), empty: none && !own && !data.error, copy: own ? '' : copyValueText(data.value, f, vm.kinds), field: f, data } satisfies DetailField & { field: Field; data: unknown }
		})
	const rowProps = $derived(propsOf(fields))
	const calcProps = $derived(propsOf(calculated))
	const dataProps = $derived(details(data, { hide: vm.source.fields.map((f) => f.id) }).map((d) => ({ key: d.key, label: d.label, testid: `dialog-data-${d.key}`, live: true, detail: d }) satisfies DetailField & { detail: Detail }))

	// Editing a value, as the row's page does: written as it's typed, one undo step, Esc puts it back.
	let editing = $state<string | null>(null)
	let edit = 0
	let fieldKey = ''
	let fieldWas: { value: Value; written: boolean } | null = null
	function startEdit(f: Field) {
		editing = f.id
		fieldKey = `field:${id}:${f.id}:${++edit}`
		fieldWas = { value: $state.snapshot(vm.source.cell(id, f.id).value) as Value, written: false }
	}
	function live(f: Field, text: string) {
		if (fieldWas) fieldWas.written = true
		vm.source.writeText([{ row: id, field: f.id, text }], `Edit ${f.name}`, fieldKey)
	}
	function commit(f: Field, text: string) {
		vm.source.writeText([{ row: id, field: f.id, text }], `Edit ${f.name}`, fieldKey)
		editing = fieldWas = null
	}
	function cancel(f: Field) {
		const was = fieldWas
		if (was?.written) vm.source.write([was.value == null || was.value === '' ? { row: id, field: f.id, revert: true } : { row: id, field: f.id, value: was.value }], `Edit ${f.name}`, fieldKey)
		editing = fieldWas = null
	}
	// Another row (a step) ends an edit that was open.
	$effect(() => {
		void id
		editing = fieldWas = null
	})

	const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')
	function key(e: KeyboardEvent) {
		if (editing || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
		if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
			e.preventDefault()
			vm.step(e.key === 'ArrowLeft' ? -1 : 1)
		} else if (e.key === ' ' && !(e.target as HTMLElement).closest('button, a, [role="button"], [role="checkbox"]')) {
			e.preventDefault()
			vm.close()
		}
	}

	/** The keys work wherever the focus is in the dialog, the dialog's own box too (where it rests after a click on its text). */
	function keys(el: HTMLElement) {
		const box = el.closest<HTMLElement>('[data-slot="dialog-content"]') ?? el
		box.addEventListener('keydown', key)
		return () => box.removeEventListener('keydown', key)
	}

	// --- the picture's own actions.
	let done = $state<string | null>(null)
	let doneTimer: ReturnType<typeof setTimeout> | undefined
	function did(what: string, said: string) {
		done = what
		announce(said)
		clearTimeout(doneTimer)
		doneTimer = setTimeout(() => (done = null), 1500)
	}
	/** The picture as a PNG (the one kind every clipboard takes), drawn through a canvas. */
	async function png(src: string): Promise<Blob> {
		const blob = await (await fetch(src)).blob()
		if (blob.type === 'image/png') return blob
		const bmp = await createImageBitmap(blob)
		const canvas = document.createElement('canvas')
		canvas.width = bmp.width
		canvas.height = bmp.height
		canvas.getContext('2d')?.drawImage(bmp, 0, 0)
		return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('No picture'))), 'image/png'))
	}
	async function copyImage() {
		if (!pic) return
		try {
			const blob = await png(pic)
			await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
			did('copy', 'Image copied')
		} catch {
			announce("The image couldn't be copied", { assertive: true })
		}
	}
	async function copyAddress() {
		if (!webPic) return
		await navigator.clipboard.writeText(webPic)
		did('address', 'Image URL copied')
	}
	const fileName = () => (title || 'picture').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'picture'
	async function download() {
		if (!pic) return
		try {
			const blob = await (await fetch(pic)).blob()
			const ext = blob.type.split('/')[1]?.replace('svg+xml', 'svg').replace('jpeg', 'jpg') ?? 'png'
			const url = URL.createObjectURL(blob)
			const a = document.createElement('a')
			// link-ok: an object URL this function just made from the picture's own bytes.
			a.href = url
			a.download = `${fileName()}.${ext}`
			a.click()
			setTimeout(() => URL.revokeObjectURL(url), 1000)
			did('download', 'Image downloaded')
		} catch {
			// A picture another site won't hand over (no CORS): it opens on its own, to save from there.
			if (webPic) window.open(webPic, '_blank', 'noopener,noreferrer')
		}
	}
	function openPic() {
		if (webPic) window.open(webPic, '_blank', 'noopener,noreferrer')
	}
</script>

<div class="dv-quick-box" {@attach keys}>
<div class="dv-quick" class:with-pic={!!pic} data-testid="item-dialog-body">
	{#if pic}
		<figure class="dv-quick-pic" data-testid="item-dialog-picture">
			<img src={pic} alt={title || 'Image'} draggable="false" />
			{#if at > 0}<Button variant="secondary" size="icon" class="dv-quick-step prev" aria-label="Previous row" onclick={() => vm.step(-1)} data-testid="dialog-prev" {@attach shellTooltip({ text: 'Previous', keys: '←' })}><ParasolIcon name="lucide:chevron-left" /></Button>{/if}
			{#if at >= 0 && at < vm.rowCount - 1}<Button variant="secondary" size="icon" class="dv-quick-step next" aria-label="Next row" onclick={() => vm.step(1)} data-testid="dialog-next" {@attach shellTooltip({ text: 'Next', keys: '→' })}><ParasolIcon name="lucide:chevron-right" /></Button>{/if}
			<div class="dv-quick-tools" role="toolbar" aria-label="Image">
				<Button variant="ghost" size="icon-sm" aria-label="Copy image" onclick={copyImage} data-testid="dialog-copy-image" {@attach shellTooltip({ text: 'Copy image' })}><ParasolIcon name={done === 'copy' ? 'lucide:check' : 'lucide:copy'} /></Button>
				<Button variant="ghost" size="icon-sm" aria-label="Download" onclick={download} data-testid="dialog-download" {@attach shellTooltip({ text: 'Download' })}><ParasolIcon name={done === 'download' ? 'lucide:check' : 'lucide:download'} /></Button>
				{#if webPic}
					<Button variant="ghost" size="icon-sm" aria-label="Copy image address" onclick={copyAddress} data-testid="dialog-copy-address" {@attach shellTooltip({ text: 'Copy image address' })}><ParasolIcon name={done === 'address' ? 'lucide:check' : 'lucide:link'} /></Button>
					<Button variant="ghost" size="icon-sm" aria-label="Open image in a new tab" onclick={openPic} data-testid="dialog-open-image" {@attach shellTooltip({ text: 'Open image in a new tab' })}><ParasolIcon name="lucide:external-link" /></Button>
				{/if}
			</div>
		</figure>
	{/if}
	<section class="dv-quick-info">
		<Dialog.Header>
			<Dialog.Title data-testid="item-dialog-title">{title || 'Untitled'}</Dialog.Title>
		</Dialog.Header>
		<Dialog.Body class="dv-quick-props">
			<DetailFields fields={rowProps} {editing} onedit={(p) => startEdit(p.field)}>
				{#snippet value(p)}<CellValue field={p.field} value={p.data.value} error={p.data.error} kinds={vm.kinds} row={id} wrap muted={p.data.origin === 'formula' && p.field.type === 'text'} ontoggle={!vm.writes(p.field) ? undefined : () => vm.setAll([{ row: id, field: p.field.id }], p.data.value === true ? 'no' : 'yes')} />{/snippet}
				{#snippet editor(p)}<CellEditor field={p.field} value={p.data.value} kinds={vm.kinds} rows={[id]} wrap oncommit={(t) => commit(p.field, t)} oncancel={() => cancel(p.field)} onlive={(t) => live(p.field, t)} />{/snippet}
			</DetailFields>
			{#if calcProps.length}
				<DetailFields fields={calcProps} title="Calculated">
					{#snippet value(p)}<span class="dv-quick-calc" {@attach shellTooltip({ text: p.field.computed ?? '' })}><CellValue field={p.field} value={p.data.value} kinds={vm.kinds} row={id} wrap muted /></span>{/snippet}
				</DetailFields>
			{/if}
			{#if dataProps.length}
				<DetailFields fields={dataProps} title="Data">
					{#snippet value(p)}<div class="dv-quick-data" data-testid={p.testid}><DetailValue detail={p.detail} /></div>{/snippet}
				</DetailFields>
			{/if}
		</Dialog.Body>
		<Dialog.Footer class="dv-quick-foot">
			{#if at >= 0}<span class="dv-quick-pos" data-testid="item-dialog-pos">{at + 1} of {vm.rowCount}</span>{/if}
			<span class="flex-1"></span>
			{#if !pic}
				<Button variant="ghost" size="icon-sm" aria-label="Previous row" disabled={at <= 0} onclick={() => vm.step(-1)} data-testid="dialog-prev" {@attach shellTooltip({ text: 'Previous', keys: '←' })}><ParasolIcon name="lucide:chevron-left" /></Button>
				<Button variant="ghost" size="icon-sm" aria-label="Next row" disabled={at < 0 || at >= vm.rowCount - 1} onclick={() => vm.step(1)} data-testid="dialog-next" {@attach shellTooltip({ text: 'Next', keys: '→' })}><ParasolIcon name="lucide:chevron-right" /></Button>
			{/if}
			<Button variant="outline" size="sm" onclick={() => vm.open(id, 'page')} data-testid="dialog-open-page"><ParasolIcon name="lucide:maximize-2" />Open as a page</Button>
		</Dialog.Footer>
	</section>
</div>
</div>

<style>
	/* The two columns sit in the dialog's own box (the kit's lg surface: up to 56rem by its height). */
	/* The box the columns ask about (a container can't ask about itself). */
	.dv-quick-box {
		display: flex;
		flex: 1;
		min-height: 0;
		container-type: inline-size;
	}
	.dv-quick {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		min-width: 0;
	}
	.dv-quick-pic {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		flex: 1 1 0;
		min-height: calc(var(--parasol-space-12) * 4);
		margin: 0;
		background: var(--muted);
	}
	.dv-quick-pic img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.dv-quick-pic :global(.dv-quick-step) {
		position: absolute;
		top: 50%;
		translate: 0 -50%;
		border-radius: var(--parasol-radius-full);
		box-shadow: var(--parasol-elevation-popover);
	}
	.dv-quick-pic :global(.dv-quick-step.prev) {
		left: var(--parasol-space-3);
	}
	.dv-quick-pic :global(.dv-quick-step.next) {
		right: var(--parasol-space-3);
	}
	/* The picture's toolbar shows while the pointer or the focus is on the picture, and always on a touch screen. */
	.dv-quick-tools {
		position: absolute;
		bottom: var(--parasol-space-3);
		left: 50%;
		translate: -50% 0;
		display: flex;
		gap: var(--parasol-space-0-5);
		padding: var(--parasol-space-0-5);
		border: 1px solid var(--border);
		border-radius: var(--parasol-radius-8);
		background: var(--popover);
		box-shadow: var(--parasol-elevation-popover);
		opacity: 0;
		transition: opacity var(--parasol-duration-fast) var(--parasol-ease-standard);
	}
	.dv-quick-pic:hover .dv-quick-tools,
	.dv-quick-pic:focus-within .dv-quick-tools {
		opacity: 1;
	}
	@media (hover: none) {
		.dv-quick-tools {
			opacity: 1;
		}
	}
	.dv-quick-info {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-modal-gap);
		flex: 1 1 0;
		min-height: 0;
	}
	.with-pic .dv-quick-info {
		flex: 1 1 auto;
	}
	/* Room for the picture beside the properties: the picture takes what the 320px column leaves. */
	@container (min-width: 40rem) {
		.dv-quick.with-pic {
			flex-direction: row;
		}
		.with-pic .dv-quick-pic {
			min-height: 0;
		}
		.with-pic .dv-quick-info {
			flex: 0 0 calc(var(--parasol-space-12) * 6 + var(--parasol-space-8));
			padding-bottom: var(--parasol-modal-padding);
			border-inline-start: 1px solid var(--border);
		}
	}
	.dv-quick-info :global(.parasol-fields) {
		margin-top: 0;
	}
	.dv-quick-info :global(.dv-text.num) {
		text-align: start;
	}
	.dv-quick-pos {
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		font-variant-numeric: tabular-nums;
	}
	.dv-quick-info :global(.dv-quick-foot) {
		align-items: center;
	}
	/* `live` (a value with its own controls: links, Show all) insets it like the editable values above and keeps its label on its first line. */
	.dv-quick-data {
		flex: 1;
		min-width: 0;
	}
	.dv-quick-calc {
		display: block;
		flex: 1;
		min-width: 0;
		padding: var(--parasol-space-1) var(--parasol-space-2);
		color: var(--muted-foreground);
		cursor: help;
	}
</style>
