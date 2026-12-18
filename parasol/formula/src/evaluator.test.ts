import './index'
import type { FormulaImage, FormulaImageInfo, FormulaImageLoad, FormulaNode, FormulaValue } from './types'
import { describe, expect, it } from 'vitest'
import { evaluateFormula, runFormula, runFormulaAsync } from './evaluator'
import { builtinFormulaRegistry } from './registry'
import { EMPTY, formulaLiteral, makeImage, makeList, makeText } from './values'

const none = () => EMPTY

function run(source: string, resolveVariable: (key: string) => FormulaValue = none) {
	return runFormula(source, {
		registry: builtinFormulaRegistry,
		resolveVariable,
	})
}

function ok(source: string, resolveVariable?: (key: string) => FormulaValue) {
	const result = run(source, resolveVariable)
	expect(result.errors, source).toEqual([])
	return result.value
}

describe('formula evaluator', () => {
	it('concatenates when either side is text, and adds numbers otherwise', () => {
		expect(ok('1 + 2')).toEqual({ type: 'number', value: 3 })
		expect(ok('"a" + 1')).toEqual({ type: 'text', value: 'a1' })
		expect(ok('1 + ""')).toEqual({ type: 'text', value: '1' })
	})

	it('evaluates if, and, and or lazily', () => {
		expect(ok('if(false, 1 / 0, "safe")')).toEqual({
			type: 'text',
			value: 'safe',
		})
		expect(ok('false and (1 / 0)')).toEqual({ type: 'boolean', value: false })
		expect(ok('true or (1 / 0)')).toEqual({ type: 'boolean', value: true })
	})

	it('treats a missing variable as empty', () => {
		expect(ok('empty({{ref:author}})')).toEqual({ type: 'boolean', value: true })
		expect(ok('{{ref:author}}')).toEqual(EMPTY)
	})

	it('uses a variable the resolver returns', () => {
		expect(
			ok('{{ref:title}}.upper()', () => makeText('Sunflower')),
		).toEqual({ type: 'text', value: 'SUNFLOWER' })
	})

	it('looks up functions without caring about case', () => {
		expect(ok('UPPER("ab")')).toEqual({ type: 'text', value: 'AB' })
	})

	it('stops at the first runtime error', () => {
		const result = run('1 / 0 + upper("a")')
		expect(result.errors).toHaveLength(1)
		expect(result.errors[0]?.kind).toBe('runtime')
		expect(result.errors[0]?.message).toMatch(/divide by zero/i)
	})

	it('rejects a number that is not finite', () => {
		const huge = run('1e308 * 10')
		expect(huge.errors[0]?.kind).toBe('runtime')
		expect(huge.errors[0]?.message).toMatch(/real number/)
	})

	it('rejects too many steps', () => {
		const items: FormulaNode[] = Array.from({ length: 10_001 }, () => ({
			kind: 'number' as const,
			value: 1,
			from: 0,
			to: 1,
		}))
		const ast: FormulaNode = { kind: 'list', items, from: 0, to: 1 }
		expect(() =>
			evaluateFormula(ast, {
				registry: builtinFormulaRegistry,
				resolveVariable: none,
			}),
		).toThrow(/too many steps/)
	})

	it('fails repeat, pad, and replaceAll before they allocate without a bound', () => {
		expect(run('repeat("x", 100000000)').errors[0]?.kind).toBe('runtime')
		expect(run('padStart("x", 1000000, "y")').errors[0]?.message).toMatch(
			/100,000/,
		)
		const input = 'a'.repeat(2_000)
		expect(
			run(
				`replaceAll(${JSON.stringify(input)}, "", "${'z'.repeat(100)}")`,
			).errors[0]?.message,
		).toMatch(/100,000/)
	})

	it('clamps round precision instead of throwing', () => {
		expect(ok('round(1.239, 500)')).toEqual(ok('round(1.239, 100)'))
	})

	it('needs the expression in a loop function', () => {
		expect(run('count([1, 2, 3])').errors[0]?.message).toBe('count() takes 2 arguments, but got 1.')
		expect(run('[1, 2].filter()').errors[0]?.kind).toBe('arity')
		expect(run('map([1], current, 5)').errors[0]?.message).toBe('map() takes at most 2 arguments, but got 3.')
		expect(run('sort()').errors[0]?.message).toBe('sort() takes at least 1 argument, but got 0.')
		expect(run('sort([2, 1])').errors).toEqual([])
	})

	it('names an unknown function and an arity mistake', () => {
		expect(run('uper("a")').errors[0]).toMatchObject({
			kind: 'unknownFunction',
			message: 'there is no function called "uper".',
		})
		expect(run('upper()').errors[0]?.kind).toBe('arity')
	})
})

describe('formula image values', () => {
	const icon = (url: string): FormulaValue => makeImage({ source: 'icon', url })
	const shot: FormulaValue = makeImage({ source: 'screenshotViewport' })
	const pngInfo: FormulaImageInfo = { format: 'png', width: 180, height: 180, transparent: false }

	function refs(values: Record<string, FormulaValue>) {
		return (key: string) => values[key] ?? EMPTY
	}

	function loader(infos: Record<string, FormulaImageInfo | null>) {
		const calls: FormulaImage[] = []
		const loadImage = async (image: FormulaImage): Promise<FormulaImageLoad | null> => {
			calls.push(image)
			const key = image.url ?? image.source
			const info = infos[key]
			if (info === undefined) throw new Error(`unexpected load of ${key}`)
			if (info === null) return null
			return { url: image.url ?? `data:${key}`, info }
		}
		return { calls, loadImage }
	}

	it('reports an image it has no details for as pending', () => {
		const result = run('width({{ref:icon}})', refs({ icon: icon('https://a.com/i.png') }))
		expect(result.value).toBeNull()
		expect(result.pending?.url).toBe('https://a.com/i.png')
	})

	it('uses details the image already carries', () => {
		const known = makeImage({ source: 'icon', url: 'https://a.com/i.png', info: pngInfo })
		expect(ok('{{ref:icon}}.minDimension()', refs({ icon: known }))).toEqual({
			type: 'number',
			value: 180,
		})
	})

	it('loads an image on demand and runs again', async () => {
		const { calls, loadImage } = loader({ 'https://a.com/i.png': pngInfo })
		const result = await runFormulaAsync('fileType({{ref:icon}}) + " " + width({{ref:icon}})', {
			registry: builtinFormulaRegistry,
			resolveVariable: refs({ icon: icon('https://a.com/i.png') }),
			loadImage,
		})
		expect(result.errors).toEqual([])
		expect(result.value).toEqual({ type: 'text', value: 'png 180' })
		expect(calls).toHaveLength(1)
	})

	it('takes a screenshot only when the chosen branch needs it', async () => {
		const thumb = makeImage({ source: 'thumbnail', url: 'https://a.com/t.jpg' })
		const formula = 'if(missing({{ref:thumb}}), {{ref:shot}}, {{ref:thumb}})'
		const withThumb = loader({})
		const kept = await runFormulaAsync(formula, {
			registry: builtinFormulaRegistry,
			resolveVariable: refs({ thumb, shot }),
			loadImage: withThumb.loadImage,
		})
		expect(kept.value).toEqual(thumb)
		expect(withThumb.calls).toEqual([])

		const noThumb = loader({ screenshotViewport: pngInfo })
		const taken = await runFormulaAsync(formula, {
			registry: builtinFormulaRegistry,
			resolveVariable: refs({ shot }),
			loadImage: noThumb.loadImage,
		})
		expect(noThumb.calls).toHaveLength(1)
		expect(taken.value?.type === 'image' && taken.value.value.url).toBe('data:screenshotViewport')
		expect(taken.loaded.map((image) => image.source)).toEqual(['screenshotViewport'])
	})

	it('does not load an image for a branch that is not chosen', async () => {
		const { calls, loadImage } = loader({})
		const result = await runFormulaAsync('if(true, "a", "b" + width({{ref:shot}}))', {
			registry: builtinFormulaRegistry,
			resolveVariable: refs({ shot }),
			loadImage,
		})
		expect(result.value).toEqual({ type: 'text', value: 'a' })
		expect(calls).toEqual([])
	})

	it('find() loads icons only until one matches', async () => {
		const { calls, loadImage } = loader({
			'https://a.com/1.png': { format: 'png', width: 32, height: 32, transparent: true },
			'https://a.com/2.svg': { format: 'svg', width: 64, height: 64, transparent: true },
		})
		const icons = makeList([
			icon('https://a.com/1.png'),
			icon('https://a.com/2.svg'),
			icon('https://a.com/3.ico'),
		])
		const result = await runFormulaAsync(
			'find({{ref:icons}}, fileType(current) == "svg" and isTransparent(current))',
			{ registry: builtinFormulaRegistry, resolveVariable: refs({ icons }), loadImage },
		)
		expect(result.value?.type === 'image' && result.value.value.url).toBe('https://a.com/2.svg')
		expect(calls.map((image) => image.url)).toEqual(['https://a.com/1.png', 'https://a.com/2.svg'])
	})

	it('treats an image that cannot be loaded as size 0 with no type', async () => {
		const { loadImage } = loader({ 'https://a.com/gone.png': null })
		const result = await runFormulaAsync(
			'[width({{ref:icon}}), fileType({{ref:icon}}), isTransparent({{ref:icon}})]',
			{
				registry: builtinFormulaRegistry,
				resolveVariable: refs({ icon: icon('https://a.com/gone.png') }),
				loadImage,
			},
		)
		expect(result.errors).toEqual([])
		expect(formulaLiteral(result.value!)).toBe('[0, empty, false]')
	})

	it('gives empty for a missing image', () => {
		expect(ok('width({{ref:none}})')).toEqual(EMPTY)
		expect(ok('isTransparent({{ref:none}})')).toEqual({ type: 'boolean', value: false })
	})

	it('compares, prints, and type-checks images', () => {
		const a = icon('https://a.com/i.png')
		expect(ok('{{ref:a}} == {{ref:b}}', refs({ a, b: icon('https://a.com/i.png') }))).toEqual({
			type: 'boolean',
			value: true,
		})
		expect(ok('{{ref:a}} == {{ref:b}}', refs({ a, b: shot }))).toEqual({
			type: 'boolean',
			value: false,
		})
		expect(formulaLiteral(a)).toBe('image("https://a.com/i.png")')
		expect(formulaLiteral(shot)).toBe('image(Screenshot (viewport))')
		expect(run('upper({{ref:a}})', refs({ a })).errors[0]?.message).toBe(
			'upper() needs text for "text", but got an image.',
		)
		expect(run('if(true, {{ref:a}}, "none")', refs({ a })).errors[0]?.message).toContain(
			'needs the same type for each branch',
		)
	})
})
