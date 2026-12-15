/**
 * Rich text in a text field. A text value is a plain string, or, once it has a mark,
 * a RichValue: `{ rich: paragraphs of runs }` (@parasolui/ui/value's RichRun). Text with no marks is
 * always kept as a plain string, so plain data stays plain and a field that only ever held plain
 * text never changes shape.
 *
 * The plain text of a value (a line per paragraph) is what format, copy, CSV, sort, filters and
 * search read (./types). Every link is guarded on the way in (`richValue`, through cleanRich) and
 * again on the way out (RichText).
 *
 * An editor hands back text (CellEditor's `oncommit`), which the source parses for the field's type.
 * The rich editor's text is `richText(paras)`: the runs as JSON behind a marker no typed or pasted
 * text starts with, so every view that writes what its editor hands back keeps the marks without
 * knowing about them. The text type's parse reads it back (`fromEditorText`).
 */
import type { RichValue, Value } from './model'

/** One run of text and its marks: @parasolui/ui/value's RichRun, which RichText draws. */
export type RichRun = { text: string; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; link?: string }
/** Paragraphs of runs. */
export type RichParas = RichRun[][]
const MARKS = ['bold', 'italic', 'underline', 'strike'] as const

/*
 * The core imports nothing but itself (refs.test.ts), so the link guard and the clean-up are kept
 * here as well as in @parasolui/ui/value (webHref, cleanRich). rich.test.ts holds them to the same answers.
 */

/** webHref, the guard of design rule 75: a web or mail address as the browser reads it, else null. */
export function guardLink(url: string | null | undefined): string | null {
	const raw = (url ?? '').trim()
	if (!raw) return null
	try {
		const u = new URL(raw)
		return u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:' ? u.href : null
	} catch {
		return null
	}
}

/** The text alone, a line per paragraph. */
export const richPlain = (paras: RichParas) => paras.map((p) => p.map((r) => r.text).join('')).join('\n')
const hasMarks = (paras: RichParas) => paras.some((p) => p.some((r) => !!(r.link || MARKS.some((m) => r[m]))))
const same = (a: RichRun, b: RichRun) => a.link === b.link && MARKS.every((m) => !!a[m] === !!b[m])

/** cleanRich: untyped data as paragraphs of runs, links guarded, only true marks, like runs joined. */
export function cleanRich(input: unknown): RichParas {
	if (!Array.isArray(input)) return []
	const out: RichParas = []
	for (const para of input) {
		const runs: RichRun[] = []
		for (const raw of Array.isArray(para) ? para : []) {
			if (!raw || typeof raw !== 'object' || typeof (raw as RichRun).text !== 'string' || !(raw as RichRun).text) continue
			const r = raw as RichRun
			const run: RichRun = { text: r.text }
			for (const m of MARKS) if (r[m] === true) run[m] = true
			const link = typeof r.link === 'string' ? guardLink(r.link) : null
			if (link) run.link = link
			const last = runs[runs.length - 1]
			if (last && same(last, run)) last.text += run.text
			else runs.push(run)
		}
		out.push(runs)
	}
	return out.every((p) => !p.length) ? [] : out
}

export function isRich(v: unknown): v is RichValue {
	return !!v && typeof v === 'object' && !Array.isArray(v) && Array.isArray((v as RichValue).rich)
}

/** A value's text: a rich value's plain text, a string as it is. */
export function plainText(v: Value): string {
	return isRich(v) ? richPlain(v.rich) : typeof v === 'string' ? v : ''
}

/** Paragraphs of runs (untyped data too) as a value: links guarded, and plain text when there are no marks. */
export function richValue(paras: unknown): Value {
	const clean = cleanRich(paras)
	return hasMarks(clean) ? { rich: clean } : richPlain(clean)
}

const MARK = '\u0001rich:'

/** The rich editor's text for its runs: what it hands back through `oncommit` and `onlive`. */
export function richText(paras: RichParas): string {
	const v = richValue(paras)
	return isRich(v) ? MARK + JSON.stringify(v.rich) : (v as string)
}

/** Text an editor handed back, as a text field's value: the rich editor's runs, or the text itself. */
export function fromEditorText(text: string): Value {
	if (!text.startsWith(MARK)) return text
	try {
		return richValue(JSON.parse(text.slice(MARK.length)))
	} catch {
		return ''
	}
}

/**
 * Values joined into one, marks kept (a text formula's result, `{Area} · {Notes}`): strings and
 * rich values in order, a line break in either starting a paragraph, the ends trimmed as the
 * plain result is. Plain text when nothing in it has marks.
 */
export function joinRich(parts: Value[]): Value {
	const paras: RichRun[][] = [[]]
	for (const p of parts) {
		const ps: RichParas = isRich(p) ? p.rich : typeof p === 'string' ? p.split('\n').map((t) => (t ? [{ text: t }] : [])) : []
		ps.forEach((runs, i) => {
			if (i > 0) paras.push([])
			paras[paras.length - 1].push(...runs.map((r) => ({ ...r })))
		})
	}
	// Trimmed as `text.trim()` would: blank lines and spaces at either end go.
	while (paras.length && !richPlain([paras[0]]).trim()) paras.shift()
	while (paras.length && !richPlain([paras[paras.length - 1]]).trim()) paras.pop()
	if (paras.length) {
		const first = paras[0]
		while (first.length && !first[0].text.trimStart()) first.shift()
		if (first.length) first[0].text = first[0].text.trimStart()
		const last = paras[paras.length - 1]
		while (last.length && !last[last.length - 1].text.trimEnd()) last.pop()
		if (last.length) last[last.length - 1].text = last[last.length - 1].text.trimEnd()
	}
	return richValue(paras)
}
