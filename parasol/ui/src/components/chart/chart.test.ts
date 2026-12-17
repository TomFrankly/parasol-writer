// @parasolui/ui/chart: the axis and number maths, and each chart drawn with its accessible name, its
// tooltip on ← →, and (inside a ChartCard) the headline following the focused mark.
// The jest-dom matchers' types (the setup file loads them at run time).
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import {
	AreaChart,
	BarChart,
	BarList,
	ChartTooltip,
	Delta,
	DonutChart,
	formatChartValue,
	Heatmap,
	KpiRow,
	Legend,
	LineChart,
	Metric,
	RadarChart,
	ScatterChart,
	seriesColor,
	ShareBar,
	Sparkline,
	ticks,
	ChartFocus,
} from './index'
import ChartCardHarness from './chart-card.test.svelte'
import ChartCardSeries from './chart-card-series.test.svelte'
import { axisMax, exactValue, tickValue } from './chart-scale.svelte.js'
import { shellTipOf } from '../../desktop/shellTooltip.svelte'

afterEach(cleanup)

// jsdom has no layout: give every element a width so the charts draw.
beforeAll(() => {
	Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 480 })
})

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

describe('chart maths', () => {
	it('rounds the axis top to a nice step', () => {
		expect(ticks(87, 2)).toEqual({ top: 100, ticks: [0, 50, 100] })
		expect(ticks(1240, 4).top).toBe(1500)
		expect(ticks(0, 2).top).toBeGreaterThan(0)
	})
	it('formats values in each preset', () => {
		expect(formatChartValue(7462, 'currency')).toBe('$7,462')
		expect(formatChartValue(32956, 'compact')).toBe('33K')
		expect(formatChartValue(12.345, 'percent')).toBe('12.3%')
		expect(formatChartValue(119.6, 'duration')).toBe('2m 00s')
		expect(formatChartValue(48200, 'number', true)).toBe('48.2K')
		expect(formatChartValue(3, (v) => `${v} pts`)).toBe('3 pts')
	})
	it('a percent under 1% keeps two decimals', () => {
		expect(formatChartValue(0.02, 'percent')).toBe('0.02%')
		expect(formatChartValue(0, 'percent')).toBe('0%')
		expect(formatChartValue(1.25, 'percent')).toBe('1.3%')
	})
	it('values under 1 get an axis of their own, not 0 to 1', () => {
		expect(axisMax([0.012, 0.03, 0.02])).toBe(0.03)
		expect(axisMax([])).toBe(1)
		expect(axisMax([0, -2])).toBe(1)
		expect(ticks(axisMax([0.012, 0.03]), 2)).toEqual({ top: 0.03, ticks: [0, 0.015, 0.03] })
	})
	it('axis ticks keep the decimals a small step needs', () => {
		expect([0, 0.015, 0.03].map((t) => tickValue(t, 'percent'))).toEqual(['0%', '0.015%', '0.03%'])
		expect([0, 0.25, 0.5].map((t) => tickValue(t))).toEqual(['0', '0.25', '0.5'])
		expect(tickValue(2.5, 'currency')).toBe('$2.5')
		expect(tickValue(48200)).toBe('48.2K')
		expect(tickValue(50, 'percent')).toBe('50%')
		expect(tickValue(3, (v) => `${v} pts`)).toBe('3 pts')
	})
	it('colors series in order and never cycles', () => {
		expect(seriesColor(0)).toBe('var(--parasol-chart-1)')
		expect(seriesColor(7)).toBe('var(--parasol-chart-8)')
		expect(seriesColor(8)).toBe('var(--parasol-chart-axis)')
		expect(seriesColor(2, 'red')).toBe('red')
	})
	it('ChartFocus holds a value and its name', () => {
		const f = new ChartFocus()
		f.set(4, 'Tue')
		expect([f.value, f.label]).toEqual([4, 'Tue'])
	})
})

describe('small parts', () => {
	it('Delta says its sign in words and colors by which way is better', () => {
		render(Delta, { value: -3.2, better: 'down' })
		const d = screen.getByLabelText('−3.2% vs previous period')
		expect(d).toHaveAttribute('data-good', 'true')
	})
	it('Metric formats its value', () => {
		render(Metric, { value: 1200, format: 'currency' })
		expect(document.querySelector('.parasol-metric')).toBeInTheDocument()
	})
	it('Delta draws an arrow for its direction, and none for no change', () => {
		render(Delta, { value: 5.2 })
		const up = screen.getByLabelText('+5.2% vs previous period')
		expect(up).toHaveTextContent('5.2%')
		expect(up.textContent).not.toContain('+')
		expect(up.querySelector('.parasol-delta-arrow')).not.toBeNull()
		cleanup()
		render(Delta, { value: 0 })
		expect(screen.getByLabelText('0% vs previous period').querySelector('.parasol-delta-arrow')).toBeNull()
	})
	it('exactValue spells out what a format shortened', () => {
		expect(exactValue(1284000, 'compact')).toBe('1,284,000')
		expect(exactValue(1234567, 'currency')).toBe('$1,234,567')
		expect(exactValue(7461.5, 'currency')).toBe('$7,461.50')
		expect(exactValue(3.846, 'percent')).toBe('3.85%')
		expect(exactValue(192, 'duration')).toBe('3m 12s')
	})
	it('Metric shows the exact value as a tooltip only when its text is shortened', () => {
		render(Metric, { value: 1284000, format: 'compact' })
		expect(shellTipOf(document.querySelector('.parasol-metric')!)?.text).toBe('1,284,000')
		cleanup()
		render(Metric, { value: 7462, format: 'currency' })
		expect(shellTipOf(document.querySelector('.parasol-metric')!)).toBeUndefined()
	})
	it('Legend lists every series', () => {
		render(Legend, { items: [{ name: 'This period' }, { name: 'Previous' }] })
		expect(screen.getByRole('list', { name: 'Legend' }).children).toHaveLength(2)
	})
	it('ChartTooltip shows a row per series', () => {
		render(ChartTooltip, { x: 10, y: 10, width: 300, title: 'Tue', rows: [{ name: 'Visitors', value: '1,204' }] })
		expect(screen.getByText('Tue')).toBeInTheDocument()
		expect(screen.getByText('1,204')).toBeInTheDocument()
	})
	it('Sparkline is hidden from screen readers unless it has a label', () => {
		render(Sparkline, { values: [1, 3, 2, 5], label: 'Rising' })
		expect(screen.getByRole('img', { name: 'Rising' })).toBeInTheDocument()
	})
	it('KpiRow shows each tile', () => {
		render(KpiRow, { items: [{ label: 'Visitors', value: 10, delta: 2, values: [1, 2] }, { label: 'Revenue', value: 5, format: 'currency' }] })
		expect(screen.getByRole('list', { name: 'Key numbers' }).children).toHaveLength(2)
		expect(screen.getByText('Revenue')).toBeInTheDocument()
	})
	it('KpiRow tiles are links with an href, buttons with onselect, and mark the current one', async () => {
		const picked: string[] = []
		render(KpiRow, { items: [{ label: 'Broken', value: 3, href: '#broken', current: true }, { label: 'OK', value: 9 }], onselect: (it: { label: string }) => picked.push(it.label) })
		const link = screen.getByRole('link', { name: /Broken/ })
		expect(link).toHaveAttribute('href', '#broken')
		expect(link).toHaveAttribute('aria-current', 'page')
		await fireEvent.click(screen.getByRole('button', { name: /OK/ }))
		expect(picked).toEqual(['OK'])
	})
	it('KpiRow tiles stay plain without href or onselect', () => {
		render(KpiRow, { items: [{ label: 'Visitors', value: 10 }] })
		expect(screen.queryByRole('link')).toBeNull()
		expect(screen.queryByRole('button')).toBeNull()
	})
	it('BarList rows are links when they have an href', () => {
		render(BarList, { items: [{ name: '/pricing', value: 40, href: '#p' }, { name: '/docs', value: 20 }] })
		expect(screen.getByRole('link', { name: /pricing/ })).toHaveAttribute('href', '#p')
		expect(screen.getByText('/docs')).toBeInTheDocument()
	})
	it('ShareBar names each share', () => {
		render(ShareBar, { parts: [{ name: 'Pro', value: 1 }, { name: 'Free', value: 3 }] })
		expect(screen.getByRole('img', { name: 'Pro 25%, Free 75%' })).toBeInTheDocument()
	})
})

describe('charts', () => {
	const step = (img: HTMLElement) => fireEvent.keyDown(img, { key: 'ArrowRight' })

	it('LineChart steps through labels with the arrow keys', async () => {
		render(LineChart, { labels: days, series: [{ name: 'Visitors', values: [1, 4, 2, 6, 5] }] })
		const img = screen.getByRole('img', { name: /Line chart: Visitors, Mon to Fri/ })
		await step(img)
		expect(document.querySelector('[data-slot="chart-tooltip"]')).toHaveTextContent('Mon')
		await step(img)
		expect(document.querySelector('[data-slot="chart-tooltip"]')).toHaveTextContent('Tue')
	})
	it('LineChart labels a small rate’s axis by its own top, not 0 to 1', () => {
		render(LineChart, { labels: days, series: [{ name: 'Rate', values: [0.01, 0.02, 0.03, 0.02, 0.01] }], format: 'percent' })
		const tickTexts = [...document.querySelectorAll('.parasol-chart-tick')].map((t) => t.textContent)
		expect(tickTexts).toContain('0.03%')
		expect(tickTexts).not.toContain('1%')
	})
	it('AreaChart totals the stack in its tooltip', async () => {
		render(AreaChart, { labels: days, series: [{ name: 'A', values: [1, 1, 1, 1, 1] }, { name: 'B', values: [2, 2, 2, 2, 2] }] })
		await step(screen.getByRole('img', { name: /Stacked area chart/ }))
		expect(screen.getByText('Total').nextElementSibling).toHaveTextContent('3')
	})
	it('BarChart draws a column per label and dims the others', async () => {
		render(BarChart, { labels: days, series: [{ name: 'Sign-ups', values: [3, 5, 2, 8, 4] }] })
		const img = screen.getByRole('img', { name: /Bar chart/ })
		expect(img.querySelectorAll('.parasol-chart-mark')).toHaveLength(5)
		await step(img)
		expect(img).toHaveClass('parasol-chart-dim')
	})
	it('DonutChart shows the total, then the stepped slice', async () => {
		render(DonutChart, { parts: [{ name: 'Desktop', value: 60 }, { name: 'Mobile', value: 40 }] })
		const img = screen.getByRole('img', { name: /Donut chart/ })
		expect(img).toHaveTextContent('100')
		await step(img)
		expect(img).toHaveTextContent('60%')
	})
	it('Heatmap steps cells with the arrow keys', async () => {
		render(Heatmap, { rows: ['Mon', 'Tue'], columns: ['9', '10'], values: [[1, 2], [3, 4]] })
		const img = screen.getByRole('img', { name: /Heatmap of 2 rows by 2 columns/ })
		await step(img)
		expect(document.querySelector('[data-slot="chart-tooltip"]')).toHaveTextContent('Mon · 9')
	})
	it('ScatterChart shows a point with both values', async () => {
		render(ScatterChart, { xLabel: 'Sessions', yLabel: 'Conversion', series: [{ name: 'Pages', points: [{ x: 10, y: 2, label: '/home' }] }] })
		await step(screen.getByRole('img', { name: /Scatter chart of Conversion against Sessions/ }))
		expect(document.querySelector('[data-slot="chart-tooltip"]')).toHaveTextContent('/home')
	})
	it('RadarChart shows every series on the stepped spoke', async () => {
		render(RadarChart, { axes: ['HP', 'Attack', 'Speed'], series: [{ name: 'Sparky', values: [35, 55, 90] }] })
		await step(screen.getByRole('img', { name: /Radar chart of HP, Attack, Speed/ }))
		expect(document.querySelector('[data-slot="chart-tooltip"]')).toHaveTextContent('35')
	})
	it('ChartCard’s headline follows the focused mark', async () => {
		// ChartCard wraps a LineChart in the fixture.
		render(ChartCardHarness)
		expect(screen.getByRole('region', { name: 'Visitors' })).toHaveTextContent('Nov 1 – Nov 5')
		await step(screen.getByRole('img'))
		expect(screen.getByRole('region', { name: 'Visitors' })).toHaveTextContent('Mon')
	})
})

describe('ChartCard legend and table', () => {
	// The axis top is the only number the plot prints above 0.
	const top = () => Math.max(...[...document.querySelectorAll('svg[role="img"] .parasol-chart-tick')].map((t) => Number(t.textContent)).filter((v) => !Number.isNaN(v)))

	it.each(['line', 'bar', 'area'] as const)('a %s chart drops a series hidden from the Legend and rescales', async (kind) => {
		render(ChartCardSeries, { kind })
		const big = screen.getByRole('button', { name: 'Big' })
		expect(big).toHaveAttribute('aria-pressed', 'true')
		expect(top()).toBeGreaterThanOrEqual(300)
		await fireEvent.click(big)
		expect(big).toHaveAttribute('aria-pressed', 'false')
		expect(top()).toBeLessThan(10)
		expect(screen.getByRole('img').getAttribute('aria-label')).not.toContain('Big')
		await fireEvent.click(big)
		expect(top()).toBeGreaterThanOrEqual(300)
	})
	it('keeps the last series shown', async () => {
		render(ChartCardSeries)
		await fireEvent.click(screen.getByRole('button', { name: 'Big' }))
		await fireEvent.click(screen.getByRole('button', { name: 'Small' }))
		expect(screen.getByRole('button', { name: 'Small' })).toHaveAttribute('aria-pressed', 'true')
	})
	it('the legend keys are one Tab stop', () => {
		render(ChartCardSeries)
		const keys = within(screen.getByRole('toolbar', { name: 'Legend' })).getAllByRole('button')
		expect(keys.map((k) => k.tabIndex)).toEqual([0, -1])
	})
	it('Show as table swaps the chart for its numbers, and back', async () => {
		render(ChartCardSeries)
		const card = screen.getByRole('region', { name: 'Visits' })
		const button = screen.getByRole('button', { name: 'Show as table' })
		expect(within(card).queryByRole('table')).toBeNull()
		await fireEvent.click(button)
		expect(button).toHaveAttribute('aria-pressed', 'true')
		const table = within(card).getByRole('table')
		expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['', 'Small', 'Big'])
		expect(within(table).getByRole('row', { name: /Tue/ })).toHaveTextContent('Tue2200')
		expect(card.querySelector('.parasol-chart-card-body')).toHaveAttribute('hidden')
		// A hidden series leaves the table too.
		await fireEvent.click(screen.getByRole('button', { name: 'Small' }))
		expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['', 'Big'])
		await fireEvent.click(button)
		expect(within(card).queryByRole('table')).toBeNull()
	})
	it('a plain Legend outside a ChartCard is a list, not buttons', () => {
		render(Legend, { items: [{ name: 'A' }, { name: 'B' }] })
		expect(screen.queryByRole('button')).toBeNull()
	})
})
