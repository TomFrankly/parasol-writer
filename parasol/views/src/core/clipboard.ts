/**
 * Blocks of values as text, the way spreadsheets put them on the clipboard (a line per row, a tab
 * between columns) and in CSV files (a comma between them). A value with the separator, a line
 * break or a quote inside goes in double quotes.
 */

/** Whether the quote at `i` opens a quoted value: one that ends right where a value does. Text that only starts with a quote ("hi" he said) is itself. */
function quotes(text: string, i: number, sep: string): boolean {
	for (let j = text.indexOf('"', i + 1); j >= 0; j = text.indexOf('"', j + 2)) {
		const next = text[j + 1]
		if (next !== '"') return next === undefined || next === sep || next === '\n' || next === '\r'
	}
	return false
}

export function parseDelimited(s: string, sep: string): string[][] {
	const text = s.replace(/\r?\n$/, '')
	const out: string[][] = [[]]
	let cur = ''
	let quoted = false
	for (let i = 0; i < text.length; i++) {
		const ch = text[i]
		if (quoted) {
			if (ch === '"' && text[i + 1] === '"') {
				cur += '"'
				i++
			} else if (ch === '"') quoted = false
			else cur += ch
		} else if (ch === '"' && !cur && quotes(text, i, sep)) quoted = true
		else if (ch === sep) {
			out[out.length - 1].push(cur)
			cur = ''
		} else if (ch === '\n' || ch === '\r') {
			if (ch === '\r' && text[i + 1] === '\n') i++
			out[out.length - 1].push(cur)
			out.push([])
			cur = ''
		} else cur += ch
	}
	out[out.length - 1].push(cur)
	return out
}

export function toDelimited(grid: string[][], sep: string): string {
	const quote = (s: string) => (s.includes(sep) || /[\n\r"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
	return grid.map((line) => line.map(quote).join(sep)).join('\n')
}

export const parseTSV = (s: string) => parseDelimited(s, '\t')
export const toTSV = (grid: string[][]) => toDelimited(grid, '\t')
/** A CSV file's lines; a leading byte-order mark (Excel writes one) is dropped. */
export const parseCSV = (s: string) => parseDelimited(s.replace(/^\uFEFF/, ''), ',')
export const toCSV = (grid: string[][]) => toDelimited(grid, ',')

/** True when text is more than one value (it has a tab or a line break), so pasting spreads it. */
export const isBlock = (s: string) => /[\t\n\r]/.test(s.replace(/\r?\n$/, ''))
