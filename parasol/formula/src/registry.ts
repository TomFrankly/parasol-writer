import type { FormulaFunctionSpec, FormulaRegistry } from './types'
import { dateFunctions } from './functions/date'
import { imageFunctions } from './functions/image'
import { listFunctions } from './functions/list'
import { logicFunctions } from './functions/logic'
import { numberFunctions } from './functions/number'
import { richTextFunctions } from './functions/richtext'
import { textFunctions } from './functions/text'
import { urlFunctions } from './functions/url'

export function createFormulaRegistry(
	specs: FormulaFunctionSpec[],
): FormulaRegistry {
	const byName = new Map<string, FormulaFunctionSpec>()
	for (const spec of specs) {
		const names = [spec.name, ...(spec.aliases ?? [])]
		for (const name of names) {
			const key = name.toLowerCase()
			if (byName.has(key)) {
				throw new Error(`Duplicate formula function "${name}".`)
			}
			byName.set(key, spec)
		}
	}
	return {
		get(name) {
			return byName.get(name.toLowerCase())
		},
		list() {
			return specs
		},
		chainableFor(type) {
			const receiver = type === 'empty' ? 'text' : type
			return specs.filter((spec) => {
				if (spec.lazy || spec.params.length === 0) return false
				if (
					'binding' in spec &&
					(spec.binding === 'let' || spec.binding === 'lets')
				) {
					return false
				}
				const first = spec.params[0].type
				const types = Array.isArray(first) ? first : [first]
				if (!receiver) return true
				if (types.includes('any') || types.includes(receiver)) return true
				return receiver === 'richtext' && types.includes('text')
			})
		},
	}
}

export const builtinFormulaFunctions: FormulaFunctionSpec[] = [
	...textFunctions,
	...richTextFunctions,
	...logicFunctions,
	...numberFunctions,
	...listFunctions,
	...urlFunctions,
	...dateFunctions,
	...imageFunctions,
]

export const builtinFormulaRegistry = createFormulaRegistry(builtinFormulaFunctions)

export const FORMULA_CATEGORIES: {
	id: FormulaFunctionSpec['category']
	label: string
}[] = [
	{ id: 'text', label: 'Text' },
	{ id: 'logic', label: 'Logic' },
	{ id: 'number', label: 'Number' },
	{ id: 'list', label: 'List' },
	{ id: 'url', label: 'URL' },
	{ id: 'date', label: 'Date' },
	{ id: 'image', label: 'Image' },
]
