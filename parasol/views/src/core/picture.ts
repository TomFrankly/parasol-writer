/**
 * An image field's value as a framed picture rather than a bare URL: @parasolui/ui/picture's `Picture`
 * (its address, focal point, zoom, credit and file details), described here by shape so the core
 * imports nothing from outside. Any `Picture` is one.
 */
export type PictureValue = {
	src: string
	thumb?: string
	/** The same picture at other widths, smallest first (@parasolui/ui/picture's `Picture.srcset`). */
	srcset?: { src: string; width: number }[]
	color?: string
	title?: string
	focus?: [number, number]
	zoom?: number
	credit?: { text: string; url?: string; license?: string; licenseUrl?: string }
	page?: string
	source?: string
	width?: number
	height?: number
	type?: string
	size?: number
}

export function isPicture(v: unknown): v is PictureValue {
	return !!v && typeof v === 'object' && !Array.isArray(v) && typeof (v as PictureValue).src === 'string'
}
