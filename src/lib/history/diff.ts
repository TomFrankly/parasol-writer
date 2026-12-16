/**
 * A line diff for comparing a revision with the note as it is: each line kept, removed (only in
 * the revision) or added (only in the note now). The lines both share at the start and end are
 * trimmed first, then the rest is a longest-common-subsequence diff; a very long middle (over
 * 4 million line pairs) is shown as removed then added instead.
 */
export type DiffLine = { kind: 'same' | 'removed' | 'added'; text: string }

const MAX_CELLS = 4_000_000

export function diffLines(before: string, after: string): DiffLine[] {
	const a = before.split('\n')
	const b = after.split('\n')
	let start = 0
	while (start < a.length && start < b.length && a[start] === b[start]) start++
	let endA = a.length
	let endB = b.length
	while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) endA--, endB--
	const head = a.slice(0, start).map((text): DiffLine => ({ kind: 'same', text }))
	const tail = a.slice(endA).map((text): DiffLine => ({ kind: 'same', text }))
	return [...head, ...middle(a.slice(start, endA), b.slice(start, endB)), ...tail]
}

function middle(a: string[], b: string[]): DiffLine[] {
	const removed = (text: string): DiffLine => ({ kind: 'removed', text })
	const added = (text: string): DiffLine => ({ kind: 'added', text })
	if (!a.length || !b.length || a.length * b.length > MAX_CELLS) return [...a.map(removed), ...b.map(added)]
	// lcs[i][j]: the longest common run of a[i..] and b[j..].
	const w = b.length + 1
	const lcs = new Uint32Array((a.length + 1) * w)
	for (let i = a.length - 1; i >= 0; i--)
		for (let j = b.length - 1; j >= 0; j--)
			lcs[i * w + j] = a[i] === b[j] ? lcs[(i + 1) * w + j + 1]! + 1 : Math.max(lcs[(i + 1) * w + j]!, lcs[i * w + j + 1]!)
	const out: DiffLine[] = []
	let i = 0
	let j = 0
	while (i < a.length && j < b.length) {
		if (a[i] === b[j]) out.push({ kind: 'same', text: a[i++]! }), j++
		else if (lcs[(i + 1) * w + j]! >= lcs[i * w + j + 1]!) out.push(removed(a[i++]!))
		else out.push(added(b[j++]!))
	}
	while (i < a.length) out.push(removed(a[i++]!))
	while (j < b.length) out.push(added(b[j++]!))
	return out
}

/** How many lines a diff adds and removes: "+3 −1". */
export function diffCounts(lines: DiffLine[]) {
	return { added: lines.filter((l) => l.kind === 'added').length, removed: lines.filter((l) => l.kind === 'removed').length }
}

export type ShownLine = DiffLine | { kind: 'folded'; count: number }

/** Folds long runs of unchanged lines, keeping `keep` on each side of a change: "12 unchanged lines". */
export function foldSame(lines: DiffLine[], keep = 3): ShownLine[] {
	const out: ShownLine[] = []
	let i = 0
	while (i < lines.length) {
		if (lines[i]!.kind !== 'same') {
			out.push(lines[i++]!)
			continue
		}
		let j = i
		while (j < lines.length && lines[j]!.kind === 'same') j++
		const before = i === 0 ? 0 : keep
		const after = j === lines.length ? 0 : keep
		if (j - i > before + after + 1) {
			out.push(...lines.slice(i, i + before), { kind: 'folded', count: j - i - before - after }, ...lines.slice(j - after, j))
		} else out.push(...lines.slice(i, j))
		i = j
	}
	return out
}

/** A piece of a changed line: changed words are marked. */
export type Part = { text: string; changed: boolean }
/** One row of a side-by-side compare: the version's line on the left, the note's now on the right (null: none there). */
export type SideRow =
	| { kind: 'same'; left: string; right: string }
	| { kind: 'change'; left: Part[] | null; right: Part[] | null }
	| { kind: 'folded'; count: number; rows: SideRow[] }

/** Words and the spaces between them, for marking what changed inside a line. */
const words = (line: string) => line.match(/\s+|[^\s]+/g) ?? []

/** The words two lines differ by: each side's pieces, changed ones marked. Long lines are marked whole. */
export function diffWords(before: string, after: string): { left: Part[]; right: Part[] } {
	const a = words(before)
	const b = words(after)
	if (a.length * b.length > 40_000) return { left: [{ text: before, changed: true }], right: [{ text: after, changed: true }] }
	const left: Part[] = []
	const right: Part[] = []
	const push = (to: Part[], text: string, changed: boolean) => {
		const last = to[to.length - 1]
		if (last && last.changed === changed) last.text += text
		else to.push({ text, changed })
	}
	for (const d of diffLines(a.join('\n'), b.join('\n'))) {
		if (d.kind !== 'added') push(left, d.text, d.kind === 'removed')
		if (d.kind !== 'removed') push(right, d.text, d.kind === 'added')
	}
	return { left, right }
}

/**
 * A line diff as side-by-side rows: unchanged lines across from each other, and each run of
 * changes paired line by line (a removed line beside the added line that took its place, its
 * changed words marked), the longer side's extra lines across from nothing. Runs of over
 * `keep * 2 + 1` unchanged lines fold, keeping `keep` on each side of a change.
 */
export function sideBySide(lines: DiffLine[], keep = 3): SideRow[] {
	const rows: SideRow[] = []
	let i = 0
	while (i < lines.length) {
		const line = lines[i]!
		if (line.kind === 'same') {
			rows.push({ kind: 'same', left: line.text, right: line.text })
			i++
			continue
		}
		const removed: string[] = []
		const added: string[] = []
		while (i < lines.length && lines[i]!.kind !== 'same') {
			const l = lines[i++]!
			;(l.kind === 'removed' ? removed : added).push(l.text)
		}
		for (let k = 0; k < Math.max(removed.length, added.length); k++) {
			const l = removed[k]
			const r = added[k]
			if (l !== undefined && r !== undefined) {
				const w = diffWords(l, r)
				rows.push({ kind: 'change', left: w.left, right: w.right })
			} else rows.push({ kind: 'change', left: l === undefined ? null : [{ text: l, changed: true }], right: r === undefined ? null : [{ text: r, changed: true }] })
		}
	}
	// Fold long unchanged runs.
	const out: SideRow[] = []
	i = 0
	while (i < rows.length) {
		if (rows[i]!.kind !== 'same') {
			out.push(rows[i++]!)
			continue
		}
		let j = i
		while (j < rows.length && rows[j]!.kind === 'same') j++
		const before = i === 0 ? 0 : keep
		const after = j === rows.length ? 0 : keep
		if (j - i > before + after + 1) {
			const hidden = rows.slice(i + before, j - after)
			out.push(...rows.slice(i, i + before), { kind: 'folded', count: hidden.length, rows: hidden }, ...rows.slice(j - after, j))
		} else out.push(...rows.slice(i, j))
		i = j
	}
	return out
}
