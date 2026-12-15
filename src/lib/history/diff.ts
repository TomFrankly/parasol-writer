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
