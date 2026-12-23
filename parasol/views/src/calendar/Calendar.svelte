<!--
  The calendar view: a month of days, each row on the day of the view's date property (Layout
  settings → Show calendar by), running to its End date property when the view has one; or a week,
  three days or a day in hours (TimeGrid.svelte), rows with a time placed at it. Its bar: Today,
  ‹ ›, and Month / Week / 3 days / Day. Show weekends (Layout settings) leaves Saturdays and Sundays
  out of the month and the week. A day with more rows than room shows "+N more", which lists
  them all. On a narrow bar the span switcher hides its labels, the title shortens, the switcher
  becomes a menu, then Today becomes an icon (rule 58). A row opens the way rows open in every layout (a click; ⌘ or Shift selects), and, when
  the source can edit its date, drags to another day (the selected rows with it), its end moving
  with it. Read-only sources show the same calendar, with no dragging and no New. Rows take the
  theme's colour, or their option's hue with Color by (Layout settings). The properties the view
  shows (its Properties page; not the dates the calendar places it by) are a line under an event's
  title, as Notion's are, in the month, the All day strip and the hours' blocks tall enough. Every
  event in the month is then as tall, so they stay in rows, and the room a week has for them is
  measured from that height; with Title lines on Auto each title wraps as it needs (up to
  MAX_TITLE_LINES) and each lane is as tall as its tallest event. The sidebar (the bar's
  first button) lists every row by day; a click there goes to the row's day and selects it.
  The keys are the item layouts' (../parts/items.ts): arrows walk the rows as they're laid out (↓ is
  a week on in a month), the month following.
-->
<script lang="ts">
	import { tick } from 'svelte'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import { Button } from '@parasolui/ui/button'
	import * as Popover from '@parasolui/ui/popover'
	import { markScrolls, SegmentedControl, shellTooltip } from '@parasolui/ui/desktop'
	import { dragFrom, LIFTED } from '@parasolui/ui/drag'
	import { fitBar } from '@parasolui/ui/toolbar'
	import { BreakText } from '@parasolui/ui/value'
	import { addDays, dayDate, daysBetween, formatTime, todayKey } from '@parasolui/ui/date-picker'
	import type { ViewModel } from '../view-model.svelte'
	import { calendarOf } from '../core/view'
	import { dayOf, optionOf } from '../core/types'
	import { asHue } from '../hue'
	import BulkEditor from '../parts/BulkEditor.svelte'
	import ItemFields from '../parts/ItemFields.svelte'
	import ItemTitle from '../parts/ItemTitle.svelte'
	import RowIcon from '../parts/RowIcon.svelte'
	import { itemCopy, itemKey, menuItem } from '../parts/items'
	import { liftGhost } from '../parts/ghost'
	import { atMinutes, momentLike, atRow, MAX_TITLE_LINES, calendarArrow, columnReader, DateReads, eventsByWeek, eventsIn, fitLanes, isWeekend, LANE_GAP, laneTops, layWeek, rowDates, shiftDate, shiftMinutes, stepAnchor, weeksFor, type Bar, type CalEvent, type CalSpan } from './place'
	import TimeGrid from './TimeGrid.svelte'

	let { vm }: { vm: ViewModel } = $props()

	const cal = $derived(calendarOf(vm.view, vm.source.fields))
	const span = $derived(cal.span)
	/** A day in the month or week shown. */
	let anchor = $state(todayKey())
	const weeks = $derived(weeksFor(anchor, span, cal.weekStart, cal.weekends))
	const hours = $derived(span !== 'month')
	const today = $derived(todayKey())
	const month = $derived(anchor.slice(0, 7))
	/** The first and last day shown. */
	const shownSpan = $derived.by((): [string, string] | null => {
		const first = weeks[0]?.[0]
		const last = weeks.at(-1)?.at(-1)
		return first && last ? [first, last] : null
	})
	// The days shown, for a source that arranges: it's asked only for their rows (and the undated ones).
	$effect(() => {
		vm.dateSpan = shownSpan
	})

	// Events in the view's order: the days shown's (`events`), and every row's only for the sidebar and the arrow keys.
	const dates = new DateReads()
	const values = $derived(cal.field ? rowDates(vm.result.rows, columnReader(vm.source), cal.field.id, cal.end?.id ?? null) : null)
	function eventsFor(span: readonly [string, string] | null): CalEvent[] {
		if (!values) return []
		dates.fit(values.rows.length)
		return eventsIn(values.rows, atRow(values), values.field, values.endField, span, dates)
	}
	const events = $derived(shownSpan ? eventsFor(shownSpan) : [])
	const allEvents = $derived(eventsFor(null))
	const byId = $derived(new Map(events.map((e) => [e.id, e])))
	/** A row's event, wherever it falls. */
	const eventOf = (id: string): CalEvent | undefined => byId.get(id) ?? (cal.field ? eventsIn([id], columnReader(vm.source), cal.field.id, cal.end?.id ?? null, null, dates)[0] : undefined)
	/** Whether a row has a date (is on the calendar somewhere). */
	const dated = (id: string) => !!cal.field && !!dates.read(vm.cell(id, cal.field.id).value).day

	/** The date can be changed here: the source edits and the date properties take a value. */
	const editable = $derived(!!vm.source.can.edit && !!cal.field && !cal.field.readOnly && !cal.field.computed && (!cal.end || (!cal.end.readOnly && !cal.end.computed)))
	const canAdd = $derived(!!vm.source.addRow && editable)

	/** The properties an event shows under its title: the view's shown ones, less the dates it's placed by. */
	const propFields = $derived(vm.fields.filter((f) => !f.primary && f.id !== cal.field?.id && f.id !== cal.end?.id))
	const hasProps = $derived(propFields.length > 0)
	/** The most lines an event's title takes. */
	const titleLines = $derived(cal.titleLines === 'auto' ? MAX_TITLE_LINES : cal.titleLines)
	// Room: how many bars fit in each week's row, measured, so the month fills the view's height. A
	// bar's height is the CSS's (--dv-cal-bar), read from a probe, or on Auto its own, measured at its
	// width (the measure layer); "+N more" takes a line of its own (MORE).
	const HEAD = 28
	const MORE = 24
	const auto = $derived(cal.titleLines === 'auto')
	let barH = $state(0)
	const BAR = $derived(barH || 22)
	const LANE = $derived(BAR + LANE_GAP)
	/** Each week's height, by week. */
	let weekHs = $state<number[]>([])
	/** On Auto: each bar's height, by week and row. */
	let barHs = $state<Record<string, number>>({})
	const barKey = (week: number, id: string) => `${week}\u0000${id}`
	const byWeek = $derived(eventsByWeek(weeks, events))
	/** Every event of each week in its lane, as if all fit: the lanes the room is measured against. */
	const full = $derived(weeks.map((w, i) => layWeek(w, byWeek[i], byWeek[i].length)))
	const laid = $derived(
		weeks.map((w, i) => {
			const tops = laneTops(full[i].bars, (b) => (auto && barHs[barKey(i, b.ev.id)]) || BAR)
			const { lanes, keep } = fitLanes(tops, (weekHs[i] ?? 0) - HEAD - 4, MORE)
			// The room a week needs: its day's number and two lanes, however tall they are.
			return { days: w, tops, need: tops[Math.min(2, tops.length - 1)], ...layWeek(w, byWeek[i], lanes, keep) }
		}),
	)

	const LONG = $derived(new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }))
	// The bar fits itself (rule 58): Month / Week drops its labels, then the month's name shortens.
	let step = $state(0)
	const title = $derived.by(() => {
		if (span === 'month') return new Intl.DateTimeFormat(undefined, { month: step >= 2 ? 'short' : 'long', year: 'numeric' }).format(dayDate(`${month}-01`))
		if (span === 'day') return new Intl.DateTimeFormat(undefined, { weekday: step >= 2 ? undefined : 'long', month: step >= 2 ? 'short' : 'long', day: 'numeric', year: 'numeric' }).format(dayDate(anchor))
		const [a, b] = [dayDate(weeks[0][0]), dayDate(weeks[0].at(-1)!)]
		const md = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
		return `${md.format(a)} – ${md.format(b)}, ${b.getFullYear()}`
	})
	const weekdays = $derived(weeks[0].map((d) => new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(dayDate(d))))
	const unit = $derived({ month: 'month', week: 'week', '3day': '3 days', day: 'day' }[span])

	const SPANS: { value: CalSpan; label: string; icon: 'lucide:calendar' | 'lucide:calendar-range' | 'lucide:columns-3' | 'lucide:calendar-1' }[] = [
		{ value: 'month', label: 'Month', icon: 'lucide:calendar' },
		{ value: 'week', label: 'Week', icon: 'lucide:calendar-range' },
		{ value: '3day', label: '3 days', icon: 'lucide:columns-3' },
		{ value: 'day', label: 'Day', icon: 'lucide:calendar-1' },
	]
	function setSpan(s: CalSpan) {
		vm.view.calendar = { ...(vm.view.calendar ?? {}), span: s }
	}

	let root = $state<HTMLDivElement>()
	$effect(() => {
		// The cleanup clears this model, not the next one the prop already gives.
		const m = vm
		vm.root = root ?? null
		const keys = (e: KeyboardEvent) => itemKey(e, vm)
		vm.keys = keys
		// A row the keys move to shows: the calendar goes to its month (or week).
		vm.reveal = (id) => {
			const e = eventOf(id)
			if (e && !weeks.flat().includes(e.start)) anchor = e.start
			queueMicrotask(() => root?.querySelector(`[data-row-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }))
		}
		// The arrows follow the calendar: in a month, ↓ is a week on.
		vm.arrow = (from, key) => calendarArrow(allEvents, from, key, span, cal.weekStart, cal.weekends)
		return () => {
			if (m.root === root) m.root = null
			if (m.keys === keys) m.keys = null
			m.reveal = null
			m.arrow = null
		}
	})

	// --- Dragging a row to another day: the days it would land on light up; release moves it.
	let drop = $state<{ from: string; to: string } | null>(null)
	const dayAt = (x: number, y: number) => document.elementsFromPoint(x, y).find((el) => el instanceof HTMLElement && el.dataset.day && root?.contains(el)) as HTMLElement | undefined

	function press(e: PointerEvent, id: string) {
		if (e.button !== 0 || !root) return
		if ((e.target as HTMLElement).closest('button, a, input')) return
		e.preventDefault()
		root.focus({ preventScroll: true })
		if (e.shiftKey) return vm.sel.pickRow(id, 'extend')
		if (e.metaKey || e.ctrlKey) return vm.sel.pickRow(id, 'toggle')
		const click = () => {
			vm.sel.clear()
			vm.sel.rowAnchor = id
			vm.open(id)
		}
		const ev = eventOf(id)
		const grabbed = dayAt(e.clientX, e.clientY)?.dataset.day
		if (!editable || !ev || !grabbed) return click()
		const ids = vm.rowsFor(id).filter(dated)
		const held = root.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(id)}"]`)
		let ghost: ReturnType<typeof liftGhost> | null = null
		let by = 0
		dragFrom(e, {
			scroller: root.querySelector<HTMLElement>('.dv-cal-scroll'),
			start: () => {
				if (held) ghost = liftGhost([held], e, { count: ids.length })
				// What's held dims in place while its ghost moves, as on a board.
				for (const r of ids) for (const el of root?.querySelectorAll(`[data-row-id="${CSS.escape(r)}"]`) ?? []) el.classList.add(LIFTED)
			},
			move: (m) => {
				ghost?.move(m)
				const over = dayAt(m.clientX, m.clientY)?.dataset.day
				by = over ? daysBetween(grabbed, over) : 0
				drop = over ? { from: addDays(ev.start, by), to: addDays(ev.end, by) } : null
			},
			end: (dragged, _, cancelled) => {
				for (const el of root?.querySelectorAll(`.${LIFTED}`) ?? []) el.classList.remove(LIFTED)
				const moves = !!by && !cancelled && dragged
				// The ghost settles onto the event on its new day, or back where it was.
				ghost?.drop(moves ? () => root?.querySelector(`[data-row-id="${CSS.escape(id)}"]`) : 'start')
				drop = null
				if (!dragged) return click()
				if (moves) move(ids, by)
			},
		})
	}

	/** Moves rows `by` days: their date, and their end date with it. One undo step. */
	function move(ids: string[], by: number) {
		const f = cal.field!.id
		const endF = cal.end?.id
		const edits = ids.flatMap((row) => {
			const out = []
			const v = vm.source.cell(row, f).value
			if (typeof v === 'string' && dayOf(v)) out.push({ row, field: f, value: shiftDate(v, by) })
			const w = endF ? vm.source.cell(row, endF).value : null
			if (endF && typeof w === 'string' && dayOf(w)) out.push({ row, field: endF, value: shiftDate(w, by) })
			return out
		})
		if (!edits.length) return
		const label = `Move ${vm.said(ids.length)}`
		const s = vm.source
		if (s.transact) s.transact(label, () => s.write(edits))
		else s.write(edits, label)
		vm.tell(`Moved ${vm.said(ids.length)}`)
	}

	/** A press on a block in the hours: ⌘ or Shift selects (true), else it's the block's own. */
	function pickTimed(e: PointerEvent, id: string) {
		root?.focus({ preventScroll: true })
		if (e.shiftKey) vm.sel.pickRow(id, 'extend')
		else if (e.metaKey || e.ctrlKey) vm.sel.pickRow(id, 'toggle')
		else return false
		return true
	}

	/** Moves rows `minutes` on in the hours: their date and their end date. One undo step. */
	function moveTime(ids: string[], minutes: number) {
		const f = cal.field!.id
		const endF = cal.end?.id
		const edits = ids.flatMap((row) =>
			[f, endF].flatMap((field) => {
				if (!field) return []
				const v = vm.source.cell(row, field).value
				return typeof v === 'string' && dayOf(v) ? [{ row, field, value: shiftMinutes(v, minutes) }] : []
			}),
		)
		if (!edits.length) return
		const label = `Move ${vm.said(ids.length)}`
		const s = vm.source
		if (s.transact) s.transact(label, () => s.write(edits))
		else s.write(edits, label)
		vm.tell(`Moved ${vm.said(ids.length)}`)
	}

	/** A row's end dragged in the hours: the End date property takes the day and time. */
	function resize(id: string, day: string, minutes: number) {
		if (!cal.end) return
		vm.source.write([{ row: id, field: cal.end.id, value: momentLike(vm.source.cell(id, cal.end.id).value, day, minutes) }], 'Change end time')
	}

	/** A new row on a day (at a time, in the hours): it takes that date, and its title is typed in place. */
	function addOn(day: string, from?: number, to?: number) {
		const s = vm.source
		if (!s.addRow || !cal.field) return
		let id = ''
		const run = () => {
			id = s.addRow!()
			vm.fillNew(id)
			const edits = [{ row: id, field: cal.field!.id, value: from === undefined ? day : atMinutes(day, from) }]
			if (cal.end && to !== undefined) edits.push({ row: id, field: cal.end.id, value: atMinutes(day, to) })
			s.write(edits)
		}
		if (s.transact) s.transact(`New ${vm.noun}`, run)
		else run()
		// A full day has no room for it: its "+N more" list opens, so its title is typed there.
		if (!hours && id && !laid.some((w) => w.bars.some((b) => b.ev.id === id))) moreDay = laid.flatMap((w) => w.days.filter((_, c) => w.hidden[c].some((e) => e.id === id)))[0] ?? null
		vm.startNew(id)
	}
	/** The day whose "+N more" list is open. */
	let moreDay = $state<string | null>(null)

	/** A row's colour with Color by: its option's hue (a multi-choice's first), as the --ev the item draws with. */
	function tone(id: string): string | undefined {
		const f = cal.color
		if (!f) return undefined
		const v = vm.cell(id, f.id).value
		const first = Array.isArray(v) ? v[0] : v
		const h = typeof first === 'string' ? asHue(optionOf(f, first)?.hue) : undefined
		return h ? `--ev: var(--parasol-hue-${h})` : undefined
	}

	// --- The sidebar: every row by day, then the rows with no date.
	const setSidebar = (open: boolean) => (vm.view.calendar = { ...(vm.view.calendar ?? {}), sidebar: open || undefined })
	const listed = $derived.by(() => {
		const sorted = [...allEvents].sort((a, b) => a.start.localeCompare(b.start) || (a.time?.getTime() ?? -1) - (b.time?.getTime() ?? -1))
		const groups: { day: string; events: CalEvent[] }[] = []
		for (const e of sorted) {
			const g = groups.at(-1)
			if (g?.day === e.start) g.events.push(e)
			else groups.push({ day: e.start, events: [e] })
		}
		return groups
	})
	const undated = $derived.by(() => {
		if (!values) return []
		const { rows, start } = values
		return rows.filter((_, i) => !dates.read(start[i]).day)
	})
	const shown = $derived(new Set(weeks.flat()))
	const DAY_NAME = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
	const DAY_YEAR = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
	function dayName(day: string) {
		if (day === today) return 'Today'
		if (day === addDays(today, 1)) return 'Tomorrow'
		if (day === addDays(today, -1)) return 'Yesterday'
		return (day.slice(0, 4) === today.slice(0, 4) ? DAY_NAME : DAY_YEAR).format(dayDate(day))
	}
	/** A row picked in the sidebar: the calendar goes to its day (its month, week or day) and selects it. */
	async function goTo(id: string) {
		const e = eventOf(id)
		vm.sel.pickRow(id, 'only')
		vm.sel.rowAnchor = id
		if (!e) return vm.open(id)
		anchor = e.start
		await tick()
		root?.querySelector(`.dv-cal-scroll [data-row-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
	}
	/** The sidebar opens at today (the first day from today with rows). */
	const atToday = (el: HTMLElement) => {
		el.querySelector<HTMLElement>('[data-list-today]')?.scrollIntoView({ block: 'start' })
	}

	const timeOf = (e: CalEvent) => (e.time && !Number.isNaN(e.time.getTime()) ? formatTime(`${String(e.time.getHours()).padStart(2, '0')}:${String(e.time.getMinutes()).padStart(2, '0')}`) : '')
	const inDrop = (day: string) => !!drop && day >= drop.from && day <= drop.to
	const dayNum = (day: string) => Number(day.slice(8))
	const daysEvents = (day: string) => events.filter((e) => e.start <= day && e.end >= day)
</script>

{#snippet bar(e: CalEvent, inList = false)}
	<!-- A day's "+N more" list is in a popover, outside the calendar: a box of this component's own
	     round each of its events carries the event's look there. -->
	{#if inList}<div class="dv-cal-pop">{@render event(e, true)}</div>{:else}{@render event(e, false)}{/if}
{/snippet}

{#snippet event(e: CalEvent, inList: boolean)}
	{@const on = vm.sel.isRow(e.id)}
	{@const t = timeOf(e)}
	<!-- Drawn as selected unless it's the open event selected on its own (vm.showsSelected): that one keeps the open look. -->
	<div
		class="dv-cal-item"
		class:on={vm.showsSelected(e.id)}
		class:current={vm.opened === e.id}
		class:hidden-row={vm.view.hiddenRows.includes(e.id)}
		class:in-list={inList}
		class:draggable={editable}
		class:rows={hasProps || cal.titleLines !== 1}
		data-row-id={inList ? undefined : e.id}
		data-testid={inList ? 'calendar-more-item' : 'calendar-item'}
		style={tone(e.id)}
		role={inList ? 'button' : 'gridcell'}
		tabindex="-1"
		aria-selected={inList ? undefined : on}
		onpointerdown={(ev) => (inList ? undefined : press(ev, e.id))}
		onclick={() => inList && vm.open(e.id)}
		onkeydown={(ev) => inList && ev.key === 'Enter' && vm.open(e.id)}
		oncontextmenu={(ev) => menuItem(ev, vm, e.id)}
	>
		<span class="dv-cal-top">
			<!-- The title starts at the event's edge on every line: the time follows it. -->
			<RowIcon {vm} id={e.id} size="1.15em" place="card" toggle={false} class="dv-cal-icon" />
			<ItemTitle {vm} id={e.id} lines={titleLines} class="dv-cal-title" />
			{#if t}<span class="dv-cal-time">{t}</span>{/if}
		</span>
		<!-- A press here is the event's (it opens or drags it), so the values aren't buttons of their own. -->
		{#if hasProps}<span class="dv-cal-props"><ItemFields {vm} id={e.id} fields={propFields} line sets={false} /></span>{/if}
	</div>
{/snippet}

{#snippet measured(b: Bar, week: number)}
	<!-- A bar as the month draws it on Auto, with its title's text alone (a title being typed would be a second field). -->
	<div class="dv-cal-slot" class:before={b.before} class:after={b.after} style:--span={b.span}>
		<div class="dv-cal-item rows" bind:clientHeight={() => barHs[barKey(week, b.ev.id)] ?? 0, (h) => (barHs[barKey(week, b.ev.id)] = h)}>
			<span class="dv-cal-top">
				<RowIcon {vm} id={b.ev.id} size="1.15em" place="card" toggle={false} class="dv-cal-icon" />
				<span class="dv-cal-title block truncate font-medium"><span class="dv-cal-measure-text" style:-webkit-line-clamp={MAX_TITLE_LINES}><BreakText text={vm.title(b.ev.id)} /></span></span>
				{#if timeOf(b.ev)}<span class="dv-cal-time">{timeOf(b.ev)}</span>{/if}
			</span>
			{#if hasProps}<span class="dv-cal-props"></span>{/if}
		</div>
	</div>
{/snippet}

<!-- The keys walk the rows inside (the grid below); the focus parks here between them, as on a board. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_static_element_interactions -->
<div bind:this={root} class="dv-cal" class:hours class:auto style:--n={weeks[0].length} style:--dv-cal-fields={hasProps ? 1 : 0} style:--dv-cal-lines={auto ? 1 : cal.titleLines} tabindex="0" data-focus-park onkeydown={(e) => itemKey(e, vm) && e.preventDefault()} oncopy={(e) => itemCopy(e, vm)} data-testid="calendar" data-span={span}>
	<!-- An event's height as the CSS has it (--dv-cal-bar), for the lanes above. -->
	<div class="dv-cal-probe" aria-hidden="true" bind:clientHeight={barH}></div>
	<div class="dv-cal-bar" class:tight={step >= 4} {@attach fitBar({ steps: 4, step: () => step, set: (n) => (step = n) })}>
		{#if cal.field}
			<Button variant="ghost" size="icon-sm" aria-label={cal.sidebar ? 'Hide sidebar' : 'Show sidebar'} aria-pressed={cal.sidebar} onclick={() => setSidebar(!cal.sidebar)} data-testid="calendar-sidebar-toggle" {@attach shellTooltip({ text: cal.sidebar ? 'Hide sidebar' : 'Show sidebar' })}><ParasolIcon name="lucide:panel-left" /></Button>
		{/if}
		<h2 class="dv-cal-heading" aria-live="polite" data-testid="calendar-title">{title}</h2>
		<span class="flex-1"></span>
		<SegmentedControl value={span} options={SPANS} label="Calendar span" onchange={setSpan} fit={false} labels={step >= 1 ? 'hide' : 'show'} collapsed={step >= 3} />
		{#if step >= 4}
			<Button variant="ghost" size="icon-sm" aria-label="Today" onclick={() => (anchor = today)} data-testid="calendar-today" {@attach shellTooltip({ text: 'Today' })}><ParasolIcon name="lucide:calendar-check" /></Button>
		{:else}
			<Button variant="ghost" size="sm" onclick={() => (anchor = today)} data-testid="calendar-today">Today</Button>
		{/if}
		<span class="dv-cal-steps">
			<Button variant="ghost" size="icon-sm" aria-label="Previous {unit}" onclick={() => (anchor = stepAnchor(anchor, span, -1))} data-testid="calendar-prev" {@attach shellTooltip({ text: `Previous ${unit}` })}><ParasolIcon name="lucide:chevron-left" /></Button>
			<Button variant="ghost" size="icon-sm" aria-label="Next {unit}" onclick={() => (anchor = stepAnchor(anchor, span, 1))} data-testid="calendar-next" {@attach shellTooltip({ text: `Next ${unit}` })}><ParasolIcon name="lucide:chevron-right" /></Button>
		</span>
	</div>

	{#if !cal.field}
		<p class="dv-cal-none" data-testid="calendar-no-date">A calendar shows {vm.words.rows} on a date. Add a date {vm.words.property} to see them here.</p>
	{:else}
		<div class="dv-cal-body">
		{#if cal.sidebar}
			<nav class="dv-cal-side parasol-scroll-inset" aria-label="{vm.words.Rows} by day" data-testid="calendar-sidebar" {@attach atToday} {@attach markScrolls()}>
				{#each listed as g (g.day)}
					<section class="dv-cal-side-day" class:shown={shown.has(g.day)} data-list-today={g.day >= today && !listed.some((o) => o.day >= today && o.day < g.day) ? '' : undefined}>
						<h3 class="dv-cal-side-head" class:today={g.day === today}>{dayName(g.day)}</h3>
						{#each g.events as e (e.id)}
							{@const t = timeOf(e)}
							<button type="button" class="dv-cal-side-item" class:on={vm.sel.isRow(e.id)} style={tone(e.id)} onclick={() => goTo(e.id)} ondblclick={() => vm.open(e.id)} data-list-id={e.id} data-testid="calendar-sidebar-item">
								<span class="dv-cal-side-dot" aria-hidden="true"></span>
								<ItemTitle {vm} id={e.id} lines={1} class="dv-cal-side-title" />
								{#if t}<span class="dv-cal-time">{t}</span>{/if}
							</button>
						{/each}
					</section>
				{/each}
				{#if undated.length}
					<section class="dv-cal-side-day">
						<h3 class="dv-cal-side-head">No date</h3>
						{#each undated as id (id)}
							<button type="button" class="dv-cal-side-item" class:on={vm.sel.isRow(id)} style={tone(id)} onclick={() => goTo(id)} data-list-id={id} data-testid="calendar-sidebar-item">
								<span class="dv-cal-side-dot" aria-hidden="true"></span>
								<ItemTitle {vm} {id} lines={1} class="dv-cal-side-title" />
							</button>
						{/each}
					</section>
				{/if}
				{#if !listed.length && !undated.length}<p class="dv-cal-side-none">No {vm.words.rows}</p>{/if}
			</nav>
		{/if}
		<div class="dv-cal-scroll parasol-scroll-inset" {@attach markScrolls()}>
			{#if hours}
				<div role="grid" aria-label="{title}, by {cal.field.name}" aria-readonly={!editable} aria-multiselectable="true">
					<TimeGrid {vm} days={weeks[0]} {events} {dated} {editable} {canAdd} lane={LANE} {auto} fields={propFields} resizable={!!cal.end} {bar} {tone} pick={pickTimed} onmove={moveTime} onresize={resize} onadd={addOn} dropDays={inDrop} />
				</div>
			{:else}
			<div class="dv-cal-grid" role="grid" aria-label="{title}, by {cal.field.name}" aria-readonly={!editable} aria-multiselectable="true">
				<div class="dv-cal-heads" role="row">
					{#each weekdays as w, i (i)}<div class="dv-cal-weekday" role="columnheader">{w}</div>{/each}
				</div>
				<div class="dv-cal-weeks">
					{#if auto}
						<!-- Every bar of each week at its width, unseen, for its height (`barHs`). -->
						<div class="dv-cal-measure" aria-hidden="true" inert>
							{#each full as wk, wi (weeks[wi][0])}
								<div class="dv-cal-measure-week">
									{#each weeks[wi] as day, c (day)}
										<div class="dv-cal-measure-day">
											{#each wk.bars.filter((b) => b.col === c) as b (b.ev.id)}{@render measured(b, wi)}{/each}
										</div>
									{/each}
								</div>
							{/each}
						</div>
					{/if}
					{#each laid as wk, wi (wk.days[0])}
						<div class="dv-cal-week" role="row" data-testid="calendar-week" style:--dv-cal-week-need={auto ? `${wk.need}px` : undefined} bind:clientHeight={() => weekHs[wi] ?? 0, (h) => (weekHs[wi] = h)}>
							{#each wk.days as day, c (day)}
								<div
									class="dv-cal-day"
									class:outside={day.slice(0, 7) !== month}
									class:today={day === today}
									class:weekend={isWeekend(day)}
									class:drop={inDrop(day)}
									role="gridcell"
									aria-label={LONG.format(dayDate(day))}
									data-day={day}
									data-testid="calendar-day"
								>
									<div class="dv-cal-date">
										<span class="dv-cal-num">{dayNum(day) === 1 && span === 'month' ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(dayDate(day)) : dayNum(day)}</span>
										{#if canAdd}
											<Button variant="ghost" size="icon-xs" class="dv-cal-add" aria-label="New on {LONG.format(dayDate(day))}" onclick={() => addOn(day)} data-testid="calendar-add" {@attach shellTooltip({ text: 'New' })}><ParasolIcon name="lucide:plus" /></Button>
										{/if}
									</div>
									{#each wk.bars.filter((b) => b.col === c) as b (b.ev.id)}
										<div class="dv-cal-slot" class:before={b.before} class:after={b.after} style:top="{HEAD + wk.tops[b.lane]}px" style:--span={b.span}>
											{@render bar(b.ev)}
										</div>
									{/each}
									{#if wk.more[c]}
										<Popover.Root bind:open={() => moreDay === day, (on) => (moreDay = on ? day : moreDay === day ? null : moreDay)}>
											<Popover.Trigger class="dv-cal-more" style="top: {HEAD + wk.tops[wk.used]}px" data-testid="calendar-more">+{wk.more[c]}<span class="dv-cal-more-word">{' more'}</span></Popover.Trigger>
											<Popover.Content class="w-64 gap-1 p-1.5" align="start" aria-label={LONG.format(dayDate(day))}>
												<p class="dv-cal-more-head">{LONG.format(dayDate(day))}</p>
												{#each daysEvents(day) as e (e.id)}{@render bar(e, true)}{/each}
											</Popover.Content>
										</Popover.Root>
									{/if}
								</div>
							{/each}
						</div>
					{/each}
				</div>
			</div>
			{/if}
		</div>
		</div>
	{/if}
</div>
<!-- Edit property and the bulk bar's buttons open their editor here, wherever the view is placed. -->
<BulkEditor {vm} />

<style>
	.dv-cal {
		--dv-cal-weekend: color-mix(in srgb, var(--parasol-tint-hover) 50%, transparent);
		/* An event's height: its title's lines (Title lines), then a line of its properties when it shows them. */
		--dv-cal-bar: calc(22px + (var(--dv-cal-lines, 1) - 1) * var(--parasol-leading-label) + var(--dv-cal-fields, 0) * 20px);
		--dv-cal-lane: calc(var(--dv-cal-bar) + 2px);
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}
	.dv-cal-probe {
		position: absolute;
		width: 0;
		height: var(--dv-cal-bar);
		visibility: hidden;
		pointer-events: none;
	}
	.dv-cal-bar {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
		padding: var(--parasol-space-2) var(--parasol-space-4);
	}
	/* Its last form (a phone): the inset, not the gutter, at the sides. */
	.dv-cal-bar.tight {
		padding-inline: var(--parasol-space-2);
	}
	/* fitBar measures what each form needs, so nothing in the bar shrinks. */
	.dv-cal-bar > :global(*) {
		flex-shrink: 0;
	}
	.dv-cal-heading {
		margin: 0;
		font-size: var(--parasol-type-title);
		font-weight: 600;
		white-space: nowrap;
	}
	.dv-cal-steps {
		display: flex;
	}
	.dv-cal-none {
		margin: var(--parasol-space-6) var(--parasol-space-4);
		color: var(--muted-foreground);
	}
	/* The sidebar beside the calendar. */
	.dv-cal-body {
		flex: 1;
		display: flex;
		min-height: 0;
	}
	.dv-cal-side {
		flex: none;
		width: calc(var(--parasol-space-12) * 5);
		overflow-y: auto;
		padding: 0 var(--parasol-space-2) var(--parasol-space-3) var(--parasol-space-3);
		border-inline-end: 1px solid var(--border);
	}
	.dv-cal-side-day + .dv-cal-side-day {
		margin-top: var(--parasol-space-2);
	}
	.dv-cal-side-head {
		position: sticky;
		top: 0;
		z-index: 1;
		margin: 0;
		padding: var(--parasol-space-1-5) var(--parasol-space-1-5) var(--parasol-space-1);
		background: var(--background);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		font-weight: 600;
	}
	.dv-cal-side-head.today {
		color: var(--destructive-text);
	}
	.dv-cal-side-item {
		--ev: var(--primary);
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
		width: 100%;
		height: var(--parasol-space-7);
		padding: 0 var(--parasol-space-1-5);
		border-radius: var(--parasol-radius-4);
		color: var(--foreground);
		font-size: var(--parasol-type-label);
		text-align: start;
		cursor: pointer;
	}
	@media (hover: hover) {
		.dv-cal-side-item:hover:not(.on) {
			background: var(--accent);
		}
	}
	.dv-cal-side-item.on {
		background: color-mix(in oklab, var(--parasol-selected-hue, var(--primary)) var(--parasol-selected-mix, 9%), transparent);
	}
	/* The days on screen now read a little stronger than the rest. */
	.dv-cal-side-day:not(.shown) .dv-cal-side-item:not(.on) {
		color: var(--muted-foreground);
	}
	.dv-cal-side-dot {
		flex: none;
		width: var(--parasol-space-2);
		height: var(--parasol-space-2);
		border-radius: var(--parasol-radius-full);
		background: var(--ev);
	}
	.dv-cal-side :global(.dv-cal-side-title) {
		flex: 1;
		min-width: 0;
	}
	.dv-cal-side-none {
		margin: var(--parasol-space-3) var(--parasol-space-1-5);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
	.dv-cal-scroll {
		flex: 1;
		min-width: 0;
		min-height: 0;
		overflow: auto;
		padding: 0 var(--parasol-space-4) var(--parasol-space-3);
	}
	/* No rubber band, only on an axis it scrolls (markScrolls): grown to fit inside a page that
	   scrolls, the calendar must not end the wheel there. */
	.dv-cal-side:global([data-scrolls-y]),
	.dv-cal-scroll:global([data-scrolls-y]) {
		overscroll-behavior-y: none;
	}
	.dv-cal-scroll:global([data-scrolls-x]) {
		overscroll-behavior-x: none;
	}
	/* The scrollbar's room is kept while it's away (scrollbars.css), so nothing moves sideways when
	   it comes and goes; the end padding gives the gutter back, so with no scrollbar it looks the same. */
	@supports selector(::-webkit-scrollbar) {
		.dv-cal-scroll {
			scrollbar-gutter: stable;
			padding-inline-end: calc(var(--parasol-space-4) - var(--parasol-scrollbar-gutter));
		}
	}
	.dv-cal-grid {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-width: calc(var(--parasol-space-12) * 10);
	}
	.dv-cal-heads {
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
	}
	.dv-cal-weekday {
		padding: var(--parasol-space-1) var(--parasol-space-2);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		text-align: end;
	}
	/* The lines between days are the gaps over the border colour. */
	.dv-cal-weeks {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 1px;
		border: 1px solid var(--border);
		border-radius: var(--parasol-radius-8);
		background: var(--border);
		overflow: hidden;
		position: relative;
	}
	.dv-cal-week {
		flex: 1 1 0;
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
		gap: 1px;
		/* Room for the day's number and two events, however tall an event is (on Auto, its two lanes'). */
		min-height: max(calc(var(--parasol-space-12) * 2), calc(28px + var(--dv-cal-week-need, 2 * var(--dv-cal-lane)) + var(--parasol-space-1)));
	}
	/* Title lines on Auto: a bar is as tall as its title wraps to (a one-line event's height at least). */
	.dv-cal.auto :global(.dv-cal-slot) {
		height: auto;
	}
	.dv-cal.auto :global(.dv-cal-slot > .dv-cal-item) {
		min-height: var(--dv-cal-bar);
	}
	.dv-cal-measure {
		position: absolute;
		inset-inline: 0;
		top: 0;
		visibility: hidden;
		pointer-events: none;
	}
	.dv-cal-measure-week {
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
		gap: 1px;
	}
	.dv-cal-measure-day {
		position: relative;
		min-width: 0;
	}
	.dv-cal-measure-text {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		overflow: hidden;
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.dv-cal-day {
		position: relative;
		min-width: 0;
		background: var(--background);
	}
	/* Saturdays and Sundays: a faint tint (half the hover tint), as Notion and Google Calendar shade them. */
	.dv-cal-day.weekend {
		background: linear-gradient(var(--dv-cal-weekend), var(--dv-cal-weekend)) var(--background);
	}
	.dv-cal-day.drop {
		background: color-mix(in oklab, var(--primary) 10%, var(--background));
	}
	/* The day's number at the end, New before it when both fit; in a day too narrow for both
	   ("Dec 1" in a phone's month) New wraps onto a line the head's height cuts off. */
	.dv-cal-date {
		display: flex;
		flex-direction: row-reverse;
		flex-wrap: wrap;
		align-items: center;
		align-content: flex-start;
		gap: var(--parasol-space-1);
		height: 28px;
		padding: 2px var(--parasol-space-1-5) 0;
		overflow: hidden;
		container-type: inline-size;
	}
	/* A narrow day draws its head tighter, so New still fits beside a day's number. */
	@container (max-width: 4.5rem) {
		.dv-cal-num {
			margin-inline-end: calc(-1 * var(--parasol-space-1));
		}
		.dv-cal-day :global(.dv-cal-add) {
			margin-inline-end: calc(-1 * var(--parasol-space-1));
		}
	}
	.dv-cal-num {
		min-width: var(--parasol-space-6);
		height: var(--parasol-space-6);
		padding: 0 var(--parasol-space-1);
		border-radius: var(--parasol-radius-full);
		font-size: var(--parasol-type-label);
		line-height: var(--parasol-space-6);
		text-align: center;
		color: var(--foreground);
		/* "Dec 1" stays on one line in a narrow day: New (shown on hover) gives way to it. */
		flex: none;
		white-space: nowrap;
	}
	/* Days of the months either side: the same surface, their numbers greyed (Notion's). */
	.outside .dv-cal-num {
		color: var(--muted-foreground);
	}
	/* Today: its number in red and bold with no fill, the date picker's today (macOS Calendar's
	   mini month), so a selection's fill stays the loudest thing on a day. */
	.today .dv-cal-num {
		color: var(--destructive-text);
		font-weight: 600;
	}
	/* "+N more": a quiet line under the bars that fit, opening the day's list. */
	.dv-cal :global(.dv-cal-more) {
		position: absolute;
		left: var(--parasol-space-1);
		right: var(--parasol-space-1);
		height: 22px;
		padding: 0 var(--parasol-space-1-5);
		border-radius: var(--parasol-radius-4);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
		text-align: start;
		white-space: nowrap;
		cursor: pointer;
		container-type: inline-size;
	}
	/* A narrow day says "+2": "more" is still read out. */
	@container (max-width: 4.5rem) {
		.dv-cal :global(.dv-cal-more-word) {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}
	/* A narrow event keeps its title: the time is still read out, and the hours show it. */
	@container (max-width: 7rem) {
		:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item .dv-cal-time) {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}
	@media (hover: hover) {
		.dv-cal :global(.dv-cal-more:is(:hover, [data-state='open'])) {
			background: var(--accent);
			color: var(--foreground);
		}
	}
	/* New on a day shows on hover (and when the day holds the focus). */
	.dv-cal-day :global(.dv-cal-add) {
		opacity: 0;
	}
	/* Not while an event is dragged: the pointer is moving it, not adding one. */
	:global(html.parasol-dragging) .dv-cal-day :global(.dv-cal-add) {
		visibility: hidden;
	}
	.dv-cal-day:hover :global(.dv-cal-add),
	.dv-cal-day :global(.dv-cal-add:focus-visible) {
		opacity: 1;
	}
	/* A bar starts in its first day here and reaches across the days it covers (the 1px lines too). */
	.dv-cal :global(.dv-cal-slot) {
		position: absolute;
		left: var(--parasol-space-1);
		z-index: 1;
		width: calc(var(--span) * 100% + (var(--span) - 1) * 1px - 2 * var(--parasol-space-1));
		height: var(--dv-cal-bar);
	}
	.dv-cal :global(.dv-cal-slot.before) {
		left: 0;
		width: calc(var(--span) * 100% + (var(--span) - 1) * 1px - var(--parasol-space-1));
	}
	.dv-cal :global(.dv-cal-slot.after) {
		width: calc(var(--span) * 100% + (var(--span) - 1) * 1px - var(--parasol-space-1));
	}
	.dv-cal :global(.dv-cal-slot.before.after) {
		width: calc(var(--span) * 100% + (var(--span) - 1) * 1px);
	}
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item) {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-1);
		height: 100%;
		/* Its width is the slot's; the time below hides in a narrow one. */
		container-type: inline-size;
		padding: 0 var(--parasol-space-1-5);
		/* An event, the same in the month, the All day strip and the hours: a tint of its colour
		   (--ev: the theme's primary, or its option's hue with Color by) with a bar of it at the
		   start. The tint follows the hues' own (--parasol-hue-tint-mix, stronger in dark themes), so it
		   reads on light, dark and Yin alike. */
		--ev: var(--primary);
		border: 1px solid transparent;
		border-inline-start: 3px solid var(--ev);
		border-radius: var(--parasol-radius-4);
		--ev-mix: calc(var(--parasol-hue-tint-mix, 14%) * 1.5);
		background: color-mix(in oklab, var(--ev) var(--ev-mix), var(--background));
		color: var(--foreground);
		font-size: var(--parasol-type-label);
		overflow: hidden;
		/* A click opens it, so the pointer says so, even where it can be dragged (no open hand at
		   rest); a drag in the month shows the grabbing hand while it's held. */
		cursor: pointer;
	}
	:is(.dv-cal, .dv-cal-pop) :global(.before .dv-cal-item) {
		border-inline-start: 1px solid transparent;
		border-start-start-radius: 0;
		border-end-start-radius: 0;
	}
	:is(.dv-cal, .dv-cal-pop) :global(.after .dv-cal-item) {
		border-start-end-radius: 0;
		border-end-end-radius: 0;
	}
	/* Hover: the kit's hover tint over the event's own (a stronger mix of its colour alone barely
	   showed, in dark themes most). */
	@media (hover: hover) {
		:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item:is(:hover, .sizing):not(.on)) {
			background-image: linear-gradient(var(--parasol-tint-hover), var(--parasol-tint-hover));
		}
	}
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item:is(.current, .on)) {
		border-color: var(--ev);
	}
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item.on) {
		background: color-mix(in oklab, var(--ev) calc(var(--ev-mix) + 16%), var(--background));
	}
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item.hidden-row) {
		opacity: 0.5;
	}
	/* The page icon, the title and the time are the event's line; with its properties under them
	   they are its first row. */
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-top) {
		display: contents;
	}
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item.rows) {
		flex-direction: column;
		align-items: stretch;
		justify-content: flex-start;
		gap: 0;
		padding-block: 1px;
	}
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item.rows > .dv-cal-top) {
		display: flex;
		align-items: flex-start;
		gap: var(--parasol-space-1);
		min-width: 0;
		line-height: var(--parasol-leading-label);
	}
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item.rows > .dv-cal-top .dv-cal-icon) {
		margin-block-start: 0.1em;
	}
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-props) {
		display: flex;
		align-items: center;
		flex: none;
		min-width: 0;
		height: 20px;
		overflow: hidden;
	}
	/* A narrow day: the first values keep their width and the line cuts what's past its end (a list
	   row's line gives each value up to half, which here would leave a pill its first letter). */
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-props .dv-fields.line > .dv-field:not(:last-child)) {
		max-width: 100%;
	}
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item.in-list) {
		height: var(--parasol-space-7);
	}
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item.in-list.rows) {
		height: auto;
		min-height: var(--parasol-space-7);
		padding-block: var(--parasol-space-0-5);
	}
	/* In a list the events needn't match: one with no values has no line for them. */
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item.in-list .dv-cal-props:empty) {
		display: none;
	}
	.dv-cal-pop + .dv-cal-pop {
		margin-top: var(--parasol-space-0-5);
	}
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-time) {
		flex: none;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	/* The event's page icon: the gap spaces it. */
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item .dv-cal-icon) {
		margin-inline-end: 0;
	}
	:is(.dv-cal, .dv-cal-pop) :global(.dv-cal-item .dv-cal-title) {
		flex: 1;
		min-width: 0;
		font-weight: 500;
	}
	.dv-cal-more-head {
		margin: 0;
		padding: var(--parasol-space-1) var(--parasol-space-1-5);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-label);
	}
</style>
