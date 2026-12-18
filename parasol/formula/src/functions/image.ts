import type { FormulaArg, FormulaFunctionBase, FormulaFunctionSpec, FormulaImage, FormulaImageInfo, FormulaParam, FormulaValue } from '../types'
import { FormulaImagePending, imageInfoOf } from '../image'
import { EMPTY, makeBoolean, makeImage, makeNumber, makeText, textOf } from '../values'

/** A 64 by 32 SVG, small enough to read in an example. */
const SVG = `"data:image/svg+xml,<svg width='64' height='32'/>"`
/** A 1 by 1 PNG with no alpha channel. */
const PNG =
	'"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVQI12PQz78HAAJNAX3JWSMxAAAAAElFTkSuQmCC"'

const imageParam: FormulaParam = {
	name: 'image',
	type: 'image',
	description: 'An image from a field, a screenshot, or image()',
}

/** The image argument, or null when it is missing. */
function imageArg(args: FormulaArg[]): FormulaImage | null {
	const value = args[0] as FormulaValue
	return value.type === 'image' ? value.value : null
}

function sizeFunction(
	name: string,
	description: string,
	pick: (info: FormulaImageInfo) => number,
	examples: FormulaFunctionBase['examples'],
): FormulaFunctionSpec {
	return {
		name,
		category: 'image',
		description,
		params: [imageParam],
		returns: 'number',
		examples,
		impl: (args, ctx) => {
			const image = imageArg(args)
			if (!image) return EMPTY
			return makeNumber(pick(imageInfoOf(image, ctx)))
		},
	}
}

export const imageFunctions: FormulaFunctionSpec[] = [
	{
		name: 'image',
		category: 'image',
		description:
			'Makes an image from its address. Empty when the text is empty. Use it to compare page images with an image you choose.',
		params: [{ name: 'url', type: 'text', description: 'The image address' }],
		returns: 'image',
		examples: [
			{
				formula: 'image("https://i.ytimg.com/vi/7IczC2_u99A/hqdefault.jpg")',
				result: 'image("https://i.ytimg.com/vi/7IczC2_u99A/hqdefault.jpg")',
			},
		],
		impl: (args) => {
			const url = textOf(args[0] as FormulaValue).trim()
			return url ? makeImage({ source: 'url', url }) : EMPTY
		},
	},
	{
		name: 'imageUrl',
		category: 'image',
		description:
			'Returns the address of an image. A screenshot is taken first, and its address is the image itself.',
		params: [imageParam],
		returns: 'text',
		marks: 'plain',
		examples: [
			{
				formula: 'imageUrl(image("https://i.ytimg.com/vi/7IczC2_u99A/hqdefault.jpg"))',
				result: '"https://i.ytimg.com/vi/7IczC2_u99A/hqdefault.jpg"',
			},
		],
		impl: (args, ctx) => {
			const image = imageArg(args)
			if (!image) return EMPTY
			if (!image.url) throw new FormulaImagePending(image)
			return makeText(image.url, ctx)
		},
	},
	sizeFunction(
		'width',
		"Returns an image's width in pixels. 0 when the image can't be loaded.",
		(info) => info.width,
		[{ formula: `width(image(${SVG}))`, result: '64' }],
	),
	sizeFunction(
		'height',
		"Returns an image's height in pixels. 0 when the image can't be loaded.",
		(info) => info.height,
		[{ formula: `height(image(${SVG}))`, result: '32' }],
	),
	sizeFunction(
		'minDimension',
		"Returns the shorter side of an image, in pixels. Use it to check that an icon is at least a certain size. 0 when the image can't be loaded.",
		(info) => Math.min(info.width, info.height),
		[
			{ formula: `minDimension(image(${SVG}))`, result: '32' },
			{ formula: `minDimension(image(${SVG})) >= 128`, result: 'false' },
		],
	),
	{
		name: 'fileType',
		category: 'image',
		description:
			'Returns the file type of an image, read from the file itself: "png", "jpg", "svg", "webp", "gif", "ico", "avif", or "bmp". Empty when the image can\'t be loaded.',
		params: [imageParam],
		returns: 'text',
		marks: 'plain',
		examples: [
			{ formula: `fileType(image(${SVG}))`, result: '"svg"' },
			{ formula: `fileType(image(${PNG}))`, result: '"png"' },
		],
		impl: (args, ctx) => {
			const image = imageArg(args)
			if (!image) return EMPTY
			const format = imageInfoOf(image, ctx).format
			return format ? makeText(format, ctx) : EMPTY
		},
	},
	{
		name: 'isTransparent',
		category: 'image',
		description:
			"True when part of an image is see-through, like an icon with no background. False when the image can't be loaded.",
		params: [imageParam],
		returns: 'boolean',
		examples: [{ formula: `isTransparent(image(${PNG}))`, result: 'false' }],
		impl: (args, ctx) => {
			const image = imageArg(args)
			if (!image) return makeBoolean(false)
			return makeBoolean(!!imageInfoOf(image, ctx, true).transparent)
		},
	},
]
