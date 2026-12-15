/**
 * Yin's row fills on its near-black page: the hover sits in the dark themes' band, the open row a
 * step above it and the selected fill a step above that (packages/tokens/build/theme/states.ts).
 * The ratios are worked out from the generated theme, as the browser mixes them.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..', '..')
const yin = readFileSync(join(root, 'tokens/generated/themes/yin.css'), 'utf8')
const views = readFileSync(join(root, 'views/styles/views.css'), 'utf8')

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const luminance = (rgb: number[]) => 0.2126 * toLin(rgb[0]) + 0.7152 * toLin(rgb[1]) + 0.0722 * toLin(rgb[2])
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
/** A gray's OKLab lightness, and back: color-mix(in oklab) of two grays mixes this. */
const okL = (c: number) => Math.cbrt(toLin(c))
const fromOkL = (l: number) => {
	const y = l ** 3
	return y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055
}

const decl = (css: string, name: string) => css.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim()
const pct = (v: string | undefined) => Number(v?.match(/([\d.]+)%/)?.[1]) / 100

describe("Yin's row fills", () => {
	const page = hex(decl(yin, '--color-parasol-bg-0')!)
	const ink = hex(decl(yin, '--foreground')!)
	const accent = hex(decl(yin, '--primary-solid')!)
	const pageY = luminance(page)

	// The hover wash: srgb mix of the ink at a share over transparent, painted on the page.
	const hoverShare = pct(decl(yin, '--parasol-tint-hover'))
	const hover = ratio(luminance(page.map((c, i) => c + (ink[i] - c) * hoverShare)), pageY)
	// The open and selected rows: the accent mixed into the page in OKLab (Yin's accent is white, so a gray).
	const mixed = (share: number) => ratio(luminance(page.map((c, i) => fromOkL(okL(c) + (okL(accent[i]) - okL(c)) * share))), pageY)
	const open = mixed(pct(decl(yin, '--parasol-opened-mix')))
	const selected = mixed(pct(decl(yin, '--parasol-selected-mix')))

	it('reads the colors it works from', () => {
		expect(page.every((c) => c < 0.05)).toBe(true)
		expect(hoverShare).toBeGreaterThan(0)
		expect(Number.isFinite(open) && Number.isFinite(selected)).toBe(true)
	})

	it('shows a hover as clearly as the other dark themes do', () => {
		expect(hover).toBeGreaterThanOrEqual(1.07)
		expect(hover).toBeLessThanOrEqual(1.15)
	})

	it('keeps the open row stronger than a hover and under the selected fill', () => {
		expect(open).toBeGreaterThan(hover * 1.04)
		expect(selected).toBeGreaterThan(open * 1.04)
	})

	it('takes its row fills from the theme, not from views.css', () => {
		expect(views).not.toMatch(/--parasol-(opened|selected)-mix:/)
	})
})
