<!--
  The calendar's hours, for Week, 3 days and Day: a column per day under its name, an All day strip
  for rows with no time (or running over days), and the day's hours, each timed row a block from
  its time to its end's (an hour when it has none), side by side where they overlap. A block an hour
  long or more shows the view's shown properties on a line under its title (in an hour's block they
  take the time's line: the block's place says the time). A red line marks now. When the source can edit, a block drags to another time or day (quarter hours), its bottom
  edge drags its end (with an End date property), and a press or drag on an empty slot makes a new
  row there. Calendar.svelte owns the rows: this reports moves, ends and new rows to it.
-->
<script lang="ts">
	import type { Snippet } from 'svelte'
	import * as Popover from '@parasolui/ui/popover'
	import { dragFrom } from '@parasolui/ui/drag'
	import { dayDate, formatTime, todayKey } from '@parasolui/ui/date-picker'
	import type { ViewModel } from '../view-model.svelte'
	import type { Field } from '../core/model'
	import ItemFields from '../parts/ItemFields.svelte'
	import ItemTitle from '../parts/ItemTitle.svelte'
	import RowIcon from '../parts/RowIcon.svelte'
	import { menuItem } from '../parts/items'
	import { MAX_TITLE_LINES, isTimed, isWeekend, LANE_GAP, laneTops, layDay, layWeek, minutesOf, type CalEvent, type Slot } from './place'

	let {
		vm,
		days,
		events,
		dated,
		editable,
		canAdd,
		resizable,
		lane = 24,
		auto = false,
		fields = [],
		bar,
		pick,
		tone,
		onmove,
		onresize,
		onadd,
		dropDays,
	}: {
		vm: ViewModel
		/** The days shown, in order. */
		days: string[]
		/** The events on the days shown (at least). */
		events: CalEvent[]
		/** Whether a row has a date, so it moves with the others dragged (wherever it is on the calendar). */
		dated: (id: string) => boolean
		/** Rows drag to another time. */
		editable: boolean
		/** An empty slot makes a new row. */
		canAdd: boolean
		/** A block's bottom edge sets its end (the view has an End date property). */
		resizable: boolean
		/** A lane of the All day strip, in px: an event's height and its gap (Calendar measures it). */
		lane?: number
		/** Title lines on Auto: an All day bar is as tall as its title wraps to, and each lane as tall as its tallest bar. */
		auto?: boolean
		/** The properties the view shows: a line of values under a block's title, when the block is tall enough. */
		fields?: Field[]
		/** A row's bar in the All day strip (and its "+N more" list), as the month draws it. */
		bar: Snippet<[CalEvent, boolean]>
		/** A press on a block: true when it was a selection (⌘ or Shift) and nothing else should happen. */
		pick: (e: PointerEvent, id: string) => boolean
		/** A row's colour (Color by), as an inline --ev, or undefined for the theme's. */
		tone: (id: string) => string | undefined
		/** Rows dragged `minutes` on (days are 1440). */
		onmove: (ids: string[], minutes: number) => void
		/** A row's end dragged to `minutes` from its day's midnight. */
		onresize: (id: string, day: string, minutes: number) => void
		/** A new row from `from` to `to` minutes on a day. */
		onadd: (day: string, from: number, to: number) => void
		/** The days an All day bar would land on while one is dragged. */
		dropDays: (day: string) => boolean
	} = $props()

	const HOUR = 48
	/** Room above the first hour shown for its label, which sits centred on the hour's line. */
	const LABEL = 12
	const LANE = $derived(lane)
	const MAX_LANES = 3
	const snap = (m: number, to = 15) => Math.round(m / to) * to

	const today = $derived(todayKey())
	const allDay = $derived(layWeek(days, events.filter((e) => !isTimed(e)), MAX_LANES))
	/** On Auto: each All day bar's height, by row, as drawn. */
	let barHs = $state<Record<string, number>>({})
	const tops = $derived(laneTops(allDay.bars, (b) => (auto && barHs[b.ev.id]) || LANE - LANE_GAP))
	/** The strip's height: its lanes, then "+N more"'s line when a day has one. */
	const allDayH = $derived(Math.max(LANE, tops[allDay.used] + (allDay.more.some(Boolean) ? LANE : 0)))
	const slots = $derived(new Map(days.map((d) => [d, layDay(d, events)])))
	const head = new Intl.DateTimeFormat(undefined, { weekday: 'short' })
	const long = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
	const hourName = (h: number) => new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).format(new Date(2000, 0, 1, h))
	const clock = (m: number) => formatTime(`${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)

	// Now, kept to the minute.
	let now = $state(new Date())
	$effect(() => {
		const id = setInterval(() => (now = new Date()), 60_000)
		return () => clearInterval(id)
	})
	const nowMin = $derived(minutesOf(now))

	let root = $state<HTMLDivElement>()
	let cols = $state<HTMLDivElement>()
	const scroller = () => root?.closest<HTMLElement>('.dv-cal-scroll') ?? null

	// The hours open at the first timed row shown, else 8 AM, an hour before.
	let openedFor = ''
	$effect(() => {
		const key = days.join()
		if (!root || key === openedFor) return
		openedFor = key
		const first = Math.min(...days.flatMap((d) => (slots.get(d) ?? []).map((s) => s.top)), 8 * 60)
		const s = scroller()
		// LABEL more, so that hour's label (centred on its line) shows whole under the All day strip.
		if (s) s.scrollTop = Math.max(0, ((first - 60) / 60) * HOUR - LABEL)
	})

	/** Minutes from midnight at a y on screen (unsnapped), and the day under an x. */
	const minAt = (y: number) => ((y - cols!.getBoundingClientRect().top) / HOUR) * 60
	function dayAt(x: number): string | null {
		for (const el of cols?.querySelectorAll<HTMLElement>('[data-tg-day]') ?? []) {
			const r = el.getBoundingClientRect()
			if (x >= r.left && x < r.right) return el.dataset.tgDay!
		}
		return null
	}

	// What a drag would do, drawn as a box where it lands: a move, a new end or a new row.
	let ghost = $state<{ day: string; top: number; length: number; id: string | null } | null>(null)
	// A block whose end is being dragged: it takes the new length itself, with no ghost.
	let sizing = $state<{ id: string; length: number } | null>(null)

	function press(e: PointerEvent, s: Slot) {
		if (e.button !== 0 || !cols) return
		if ((e.target as HTMLElement).closest('[data-tg-grip]')) return
		e.preventDefault()
		e.stopPropagation()
		if (pick(e, s.ev.id)) return
		const open = () => {
			vm.sel.clear()
			vm.sel.rowAnchor = s.ev.id
			vm.open(s.ev.id)
		}
		if (!editable) {
			dragFrom(e, { move: () => {}, end: (dragged) => !dragged && open() })
			return
		}
		const grab = minAt(e.clientY)
		const ids = vm.rowsFor(s.ev.id).filter(dated)
		dragFrom(e, {
			scroller: scroller(),
			move: (m) => {
				const day = dayAt(m.clientX) ?? s.ev.start
				const top = Math.max(0, Math.min(24 * 60 - s.length, s.top + snap(minAt(m.clientY) - grab)))
				ghost = { day, top, length: s.length, id: s.ev.id }
			},
			end: (dragged, _, cancelled) => {
				const g = ghost
				ghost = null
				if (!dragged) return open()
				if (!g || cancelled) return
				const by = Math.round((dayDate(g.day).getTime() - dayDate(s.ev.start).getTime()) / 86_400_000) * 1440 + (g.top - s.top)
				if (by) onmove(ids, by)
			},
		})
	}

	function grip(e: PointerEvent, s: Slot) {
		if (e.button !== 0) return
		e.preventDefault()
		e.stopPropagation()
		dragFrom(e, {
			slop: 0,
			scroller: scroller(),
			move: (m) => {
				const end = Math.max(s.top + 15, Math.min(24 * 60, snap(minAt(m.clientY))))
				sizing = { id: s.ev.id, length: end - s.top }
			},
			end: (_, __, cancelled) => {
				const z = sizing
				sizing = null
				if (z && !cancelled && z.length !== s.length) onresize(s.ev.id, s.ev.start, s.top + z.length)
			},
		})
	}

	/**
	 * A press on an empty slot: a new hour there; a drag, a new row as long as the drag. With no End
	 * property a row can only be an hour, so the ghost stays an hour and follows the drag's start.
	 */
	function create(e: PointerEvent, day: string) {
		if (e.button !== 0 || !canAdd || e.target !== e.currentTarget) return
		e.preventDefault()
		const from = Math.floor(minAt(e.clientY) / 15) * 15
		dragFrom(e, {
			scroller: scroller(),
			move: (m) => {
				const to = snap(minAt(m.clientY))
				const top = Math.max(0, Math.min(from, to))
				ghost = resizable ? { day, top, length: Math.max(15, Math.abs(to - from)), id: null } : { day, top: Math.min(top, 23 * 60), length: 60, id: null }
			},
			end: (dragged, _, cancelled) => {
				const g = ghost
				ghost = null
				if (cancelled) return
				if (!dragged) {
					const top = Math.floor(from / 30) * 30
					return onadd(day, top, Math.min(24 * 60, top + 60))
				}
				if (g) onadd(day, g.top, g.top + g.length)
			},
		})
	}

	/** How many lines of text a block's height holds. */
	const room = (length: number) => Math.floor(((length / 60) * HOUR - 6) / 16)
	/** The shown properties get a line under the title once a block holds two lines (an hour). */
	const showsFields = (length: number) => fields.length > 0 && room(length) >= 2
	/** The time has its line unless the block is short, or the properties took the only line under the title. */
	const showsWhen = (length: number) => length >= 45 && (!showsFields(length) || room(length) >= 3)
	/** How many lines a block's title may take: what its height holds over the time and the properties (one when short). */
	const titleLines = (length: number) => (length < 45 ? 1 : Math.max(1, Math.min(MAX_TITLE_LINES, room(length) - (showsWhen(length) ? 1 : 0) - (showsFields(length) ? 1 : 0))))
	const pos = (s: { top: number; length: number }) => `top: ${(s.top / 60) * HOUR}px; height: ${Math.max(18, (s.length / 60) * HOUR - 2)}px`
</script>

<div bind:this={root} class="dv-tg" class:resizing={!!sizing} style:--n={days.length} style:--hour="{HOUR}px" data-testid="calendar-hours">
	<div class="dv-tg-top">
		<div class="dv-tg-heads">
			<span class="dv-tg-gutter"></span>
			{#each days as day (day)}
				<div class="dv-tg-head" class:today={day === today} role="columnheader" aria-label={long.format(dayDate(day))}>
					<span class="dv-tg-wd">{head.format(dayDate(day))}</span>
					<span class="dv-tg-num">{Number(day.slice(8))}</span>
				</div>
			{/each}
		</div>
		<div class="dv-tg-allday" style:--dv-tg-allday-h="{allDayH}px">
			<span class="dv-tg-gutter dv-tg-allday-label">All day</span>
			<div class="dv-tg-allday-days" role="row" aria-label="All day">
				{#each days as day, c (day)}
					<div class="dv-tg-allday-day" class:weekend={isWeekend(day)} class:drop={dropDays(day)} data-day={day} role="gridcell" aria-label="{long.format(dayDate(day))}, all day" data-testid="calendar-allday">
						{#each allDay.bars.filter((b) => b.col === c) as b (b.ev.id)}
							<div class="dv-cal-slot" class:before={b.before} class:after={b.after} style:top="{2 + tops[b.lane]}px" style:--span={b.span} bind:clientHeight={() => barHs[b.ev.id] ?? 0, (h) => (barHs[b.ev.id] = h)}>
								{@render bar(b.ev, false)}
							</div>
						{/each}
						{#if allDay.more[c]}
							<Popover.Root>
								<Popover.Trigger class="dv-cal-more" style="top: {2 + tops[allDay.used]}px" data-testid="calendar-more">+{allDay.more[c]}<span class="dv-cal-more-word">{' more'}</span></Popover.Trigger>
								<Popover.Content class="w-64 gap-1 p-1.5" align="start" aria-label={long.format(dayDate(day))}>
									{#each allDay.hidden[c] as e (e.id)}{@render bar(e, true)}{/each}
								</Popover.Content>
							</Popover.Root>
						{/if}
					</div>
				{/each}
			</div>
		</div>
	</div>

	<div class="dv-tg-body">
		<div class="dv-tg-hours" aria-hidden="true">
			{#each { length: 23 } as _, i (i)}<span class="dv-tg-hour" style:top="{(i + 1) * HOUR}px">{hourName(i + 1)}</span>{/each}
		</div>
		<div bind:this={cols} class="dv-tg-cols" role="row" aria-label="Hours">
			{#each days as day (day)}
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div class="dv-tg-col" class:can-add={canAdd} class:weekend={isWeekend(day)} data-tg-day={day} role="gridcell" tabindex="-1" aria-label={long.format(dayDate(day))} onpointerdown={(e) => create(e, day)} data-testid="calendar-hours-day">
					{#each slots.get(day) ?? [] as s (s.ev.id)}
						{@const on = vm.sel.isRow(s.ev.id)}
						{@const length = sizing?.id === s.ev.id ? sizing.length : s.length}
						<div
							class="dv-cal-item dv-tg-ev"
							class:on={vm.showsSelected(s.ev.id)}
							class:current={vm.opened === s.ev.id}
							class:moving={ghost?.id === s.ev.id}
							class:draggable={editable}
							class:sizing={sizing?.id === s.ev.id}
							class:short={length < 45}
							data-row-id={s.ev.id}
							data-testid="calendar-item"
							role="button"
							tabindex="-1"
							aria-pressed={on}
							style="{pos({ top: s.top, length })}; {tone(s.ev.id) ?? ''}; left: calc({s.col} / {s.cols} * 100%); width: {s.col === s.cols - 1 ? `calc(100% / ${s.cols} - 2px)` : `calc(min(100% - ${s.col} / ${s.cols} * 100%, 170% / ${s.cols}) - 2px)`}; z-index: {sizing?.id === s.ev.id ? 9 : 1 + s.col}"
							onpointerdown={(e) => press(e, s)}
							oncontextmenu={(e) => menuItem(e, vm, s.ev.id)}
						>
							<span class="dv-tg-title"><RowIcon {vm} id={s.ev.id} size="1.15em" place="card" toggle={false} class="dv-cal-icon" /><ItemTitle {vm} id={s.ev.id} lines={titleLines(length)} class="dv-cal-title" /></span>
							<!-- A short block gives its line to the title; its time is still read out. -->
							<span class={showsWhen(length) ? 'dv-tg-when' : 'sr-only'}>{clock(s.top)} – {clock(s.top + length)}</span>
							{#if showsFields(length)}<span class="dv-cal-props"><ItemFields {vm} id={s.ev.id} {fields} line sets={false} /></span>{/if}
							{#if editable && resizable}
								<!-- svelte-ignore a11y_no_static_element_interactions -->
								<div class="dv-tg-grip" data-tg-grip="" onpointerdown={(e) => grip(e, s)} data-testid="calendar-resize"></div>
							{/if}
						</div>
					{/each}
					{#if ghost && ghost.day === day}
						<div class="dv-tg-ghost" style={pos(ghost)} data-testid="calendar-ghost">
							<span>{clock(ghost.top)} – {clock(ghost.top + ghost.length)}</span>
						</div>
					{/if}
					{#if day === today}
						<div class="dv-tg-now" style:top="{(nowMin / 60) * HOUR}px" data-testid="calendar-now"></div>
					{/if}
				</div>
			{/each}
		</div>
	</div>
</div>

<style>
	.dv-tg {
		--gutter: calc(var(--parasol-space-12) + var(--parasol-space-2));
		display: flex;
		flex-direction: column;
		min-width: calc(var(--gutter) + var(--n) * var(--parasol-space-12) * 2);
	}
	/* The day names and the All day strip stay put while the hours scroll under them. */
	.dv-tg-top {
		position: sticky;
		top: 0;
		z-index: 3;
		background: var(--background);
		border-bottom: 1px solid var(--border);
	}
	.dv-tg-heads,
	.dv-tg-allday {
		display: grid;
		grid-template-columns: var(--gutter) 1fr;
	}
	.dv-tg-heads {
		grid-template-columns: var(--gutter) repeat(var(--n), minmax(0, 1fr));
	}
	.dv-tg-head {
		display: flex;
		align-items: baseline;
		justify-content: center;
		gap: var(--parasol-space-1);
		padding: var(--parasol-space-1) 0 var(--parasol-space-2);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
	.dv-tg-num {
		min-width: var(--parasol-space-6);
		height: var(--parasol-space-6);
		padding: 0 var(--parasol-space-1);
		border-radius: var(--parasol-radius-full);
		color: var(--foreground);
		font-size: var(--parasol-type-body);
		line-height: var(--parasol-space-6);
		text-align: center;
	}
	/* Today: its number in red and bold, like the month's (no fill). */
	.dv-tg-head.today {
		color: var(--destructive-text);
	}
	.dv-tg-head.today .dv-tg-num {
		color: var(--destructive-text);
		font-weight: 600;
	}
	.dv-tg-allday-label {
		align-self: start;
		padding: var(--parasol-space-1) var(--parasol-space-2) 0 0;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-caption);
		text-align: end;
	}
	.dv-tg-allday-days {
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
		gap: 1px;
		background: var(--border);
		border-inline-start: 1px solid var(--border);
	}
	.dv-tg-allday-day {
		position: relative;
		min-width: 0;
		height: calc(var(--dv-tg-allday-h) + var(--parasol-space-1));
		background: var(--background);
	}
	.dv-tg-allday-day.weekend {
		background: linear-gradient(var(--dv-cal-weekend), var(--dv-cal-weekend)) var(--background);
	}
	.dv-tg-allday-day.drop {
		background: color-mix(in oklab, var(--primary) 10%, var(--background));
	}
	.dv-tg-body {
		position: relative;
		display: grid;
		grid-template-columns: var(--gutter) 1fr;
	}
	.dv-tg-hours {
		position: relative;
		height: calc(var(--hour) * 24);
	}
	.dv-tg-hour {
		position: absolute;
		right: var(--parasol-space-2);
		transform: translateY(-50%);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-caption);
		white-space: nowrap;
	}
	/* The hour lines are each column's background, so they run under the blocks. */
	.dv-tg-cols {
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
		height: calc(var(--hour) * 24);
		border-inline-start: 1px solid var(--border);
	}
	.dv-tg-col {
		position: relative;
		min-width: 0;
		border-inline-end: 1px solid var(--border);
		background-image: linear-gradient(to bottom, var(--border) 1px, transparent 1px);
		background-size: 100% var(--hour);
	}
	/* Saturdays and Sundays: the month's faint tint, under the hour lines. */
	.dv-tg-col.weekend {
		background-image: linear-gradient(to bottom, var(--border) 1px, transparent 1px), linear-gradient(var(--dv-cal-weekend), var(--dv-cal-weekend));
		background-size: 100% var(--hour), 100% 100%;
	}
	.dv-tg-col.can-add {
		cursor: cell;
	}
	/* A timed row: a tinted block, its time under its title (beside it when short). */
	.dv-tg-cols .dv-tg-col .dv-tg-ev {
		position: absolute;
		z-index: 1;
		flex-direction: column;
		align-items: stretch;
		gap: 0;
		padding: var(--parasol-space-0-5) var(--parasol-space-1-5);
	}
	.dv-tg-cols .dv-tg-ev.short {
		flex-direction: row;
		align-items: center;
		gap: var(--parasol-space-1);
	}
	/* The title (after its page icon) keeps its line over the time; in a short block the time (the
	   start only) gives way. Its own class, not the day names' (.dv-tg-head), whose padding and
	   centering aren't a block's. */
	.dv-tg-title {
		display: flex;
		align-items: flex-start;
		gap: var(--parasol-space-1);
		min-width: 0;
	}
	.dv-tg-title :global(.dv-cal-icon) {
		margin: 0.1em 0 0;
	}
	.dv-tg-title :global(.dv-cal-title) {
		flex: 1;
		min-width: 0;
	}
	.dv-tg-cols .dv-tg-col .dv-tg-ev .dv-tg-title {
		flex: none;
	}
	.dv-tg-cols .dv-tg-col .dv-tg-ev.short .dv-tg-title {
		flex: 1;
		min-width: 0;
	}
	/* While an end is dragged, the blocks don't take the pointer: the one sized keeps its hover look
	   (.sizing) and no other lights up as the pointer passes it. */
	.dv-tg.resizing .dv-tg-ev {
		pointer-events: none;
	}
	.dv-tg.resizing .dv-tg-col {
		cursor: ns-resize;
	}
	.dv-tg-ev .dv-tg-when {
		overflow: hidden;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dv-tg-ev.moving {
		opacity: 0.4;
	}
	/* Rows that overlap cascade (Google Calendar's): each reaches past its column, the later one on
	   top with a line of the page around it, so the earlier one's title still shows. */
	.dv-tg-cols .dv-tg-col .dv-tg-ev {
		box-shadow: 0 0 0 1px var(--background);
	}
	.dv-tg-grip {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: var(--parasol-space-1-5);
		cursor: ns-resize;
	}
	.dv-tg-ghost {
		position: absolute;
		left: 0;
		right: 2px;
		z-index: 2;
		padding: var(--parasol-space-0-5) var(--parasol-space-1-5);
		border: 1px solid var(--primary);
		border-radius: var(--parasol-radius-4);
		background: color-mix(in oklab, var(--primary) 14%, transparent);
		color: var(--foreground);
		font-size: var(--parasol-type-label);
		pointer-events: none;
	}
	/* Now: a red line across today, a dot at its start. */
	.dv-tg-now {
		position: absolute;
		left: -1px;
		right: 0;
		z-index: 2;
		height: 2px;
		background: var(--destructive);
		pointer-events: none;
	}
	.dv-tg-now::before {
		content: '';
		position: absolute;
		left: calc(var(--parasol-space-1) * -1);
		top: calc(var(--parasol-space-1) * -1 + 1px);
		width: var(--parasol-space-2);
		height: var(--parasol-space-2);
		border-radius: var(--parasol-radius-full);
		background: var(--destructive);
	}
</style>
