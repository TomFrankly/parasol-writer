<!--
  CRT Mode's settings as the terminal shows them, over the page on the glass: F10 opens them. Up and down
  choose, left and right change. Started from Phosphoric's; its look is in screen.css.
-->
<script lang="ts">
	import { crtSettings } from './crt-settings.svelte'
	import { crtSections, type CrtSetting } from './settings-list'

	let { close }: { close: () => void } = $props()

	type Row = { id: string; group: string; label: string; value: string; amount?: number; step: (by: 1 | -1) => void; set?: (amount: number) => void }
	const between = (n: number) => Math.min(1, Math.max(0, n))
	const twentieth = (n: number) => between(Math.round(n * 20) / 20)
	function rowOf(group: string, s: CrtSetting): Row {
		const { id, label } = s
		if (s.kind === 'toggle') return { id, group, label, value: s.value ? 'On' : 'Off', step: () => s.set(!s.value) }
		if (s.kind === 'amount') return { id, group, label, value: `${Math.round(s.value * 100)}%`, amount: s.value, step: (by) => s.set(between(Math.round((s.value + by * 0.05) * 100) / 100)), set: s.set }
		const step = (by: 1 | -1) => {
			const at = s.options.findIndex((o) => o.value === s.value)
			s.set(s.options[at < 0 ? 0 : (at + by + s.options.length) % s.options.length].value)
		}
		return { id, group, label, value: s.shown, step }
	}
	const rows = $derived(crtSections(crtSettings.current).flatMap((section) => section.settings.map((s) => rowOf(section.label, s))))

	let at = $state(0)
	let list = $state<HTMLElement>()
	const go = (to: number) => {
		at = (to + rows.length) % rows.length
		list?.querySelectorAll<HTMLElement>('[role="spinbutton"]')[at]?.focus()
	}
	function key(e: KeyboardEvent) {
		if (e.altKey || e.ctrlKey || e.metaKey) return
		const does = {
			ArrowDown: () => go(at + 1),
			ArrowUp: () => go(at - 1),
			Tab: () => go(at + (e.shiftKey ? -1 : 1)),
			ArrowRight: () => rows[at].step(1),
			ArrowLeft: () => rows[at].step(-1),
			Enter: () => rows[at].step(1),
			' ': () => rows[at].step(1),
			Escape: close,
		}[e.key]
		if (!does) return
		does()
		e.preventDefault()
		e.stopPropagation()
	}
	const turn = (e: PointerEvent, row: Row) => {
		const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
		row.set?.(twentieth((e.clientX - box.left) / box.width))
	}
	const start = (el: HTMLElement) => el.querySelector<HTMLElement>('[role="spinbutton"]')?.focus()
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (a press beside the box closes it; Escape does too) -->
<div class="crt-cover" onpointerdown={(e) => e.target === e.currentTarget && close()}>
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div class="crt-box" role="dialog" tabindex="-1" aria-label="CRT Mode settings" onkeydown={key}>
		<!-- button-ok: a terminal's text, which the painter draws; the kit's Button has a shape of its own. -->
		<div class="crt-head"><span>Settings</span><button type="button" tabindex="-1" onclick={close}>Esc</button></div>
		<div class="crt-list" bind:this={list} {@attach start}>
			{#each rows as row, i (row.id)}
				{#if row.group !== rows[i - 1]?.group}<div class="crt-group">{row.group}</div>{/if}
				<!-- The row you're on is in inverse video, which is its focus ring. -->
				<div
					class="crt-row"
					class:crt-at={i === at}
					data-focus-park
					tabindex={i === at ? 0 : -1}
					role="spinbutton"
					aria-label={row.label}
					aria-valuenow={row.amount === undefined ? undefined : Math.round(row.amount * 100)}
					aria-valuetext={row.value}
					onfocus={() => (at = i)}
				>
					<span>{row.label}</span>
					<span class="crt-value">
						<!-- button-ok: the terminal's own arrows, as Esc above. -->
						<button type="button" tabindex="-1" aria-label="{row.label}: less" onclick={() => row.step(-1)}>&lt;</button>
						{#if row.amount === undefined}
							<span class="crt-word">{row.value}</span>
						{:else}
							<span class="crt-bar" onpointerdown={(e) => turn(e, row)} onpointermove={(e) => e.buttons & 1 && turn(e, row)}><i style:width="{row.amount * 100}%"></i></span>
						{/if}
						<!-- button-ok: the terminal's own arrows, as Esc above. -->
						<button type="button" tabindex="-1" aria-label="{row.label}: more" onclick={() => row.step(1)}>&gt;</button>
					</span>
				</div>
			{/each}
		</div>
	</div>
</div>
