/**
 * Indent and structural edits for the formula input.
 * Pure functions of a source string and a caret.
 *
 * One level is a single tab. The editor draws tabs at size 2, which is the
 * same width as the two spaces older formulas used. Shift-Tab still removes
 * one of those legacy levels in a single press.
 */

import { blockCommentEnd, inFormulaComment } from '../lexer'

export const FORMULA_INDENT = '\t'

/** Two spaces, kept so a formula saved before tab indents still outdents. */
const LEGACY_INDENT = '  '

export type SourceEdit = {
	start: number
	end: number
	text: string
	/** Caret, or the selection anchor, in the source after the edit. */
	cursor: number
	/** Selection head. Equal to `cursor` when the edit leaves no selection. */
	cursorEnd: number
}

function lineStartAt(src: string, index: number): number {
	return src.lastIndexOf('\n', index - 1) + 1
}

function collapsed(src: string, from: number, to: number): { src: string; at: number } {
	const start = Math.min(from, to)
	const end = Math.max(from, to)
	return { src: src.slice(0, start) + src.slice(end), at: start }
}

function edit(
	start: number,
	end: number,
	text: string,
	cursor: number,
	cursorEnd = cursor,
): SourceEdit {
	return { start, end, text, cursor, cursorEnd }
}

/** How many indent levels the line containing `index` has. */
export function lineTabs(src: string, index: number): number {
	let count = 0
	let i = lineStartAt(src, index)
	while (i < src.length && src[i] !== '\n') {
		if (src[i] === '\t') {
			count++
			i++
		} else if (src.startsWith(LEGACY_INDENT, i)) {
			count++
			i += LEGACY_INDENT.length
		} else break
	}
	return count
}

function leadingUnit(line: string): string {
	if (line.startsWith('\t')) return '\t'
	if (line.startsWith(LEGACY_INDENT)) return LEGACY_INDENT
	return ''
}

/** True when `pos` is between the quotes of a string. */
export function inString(src: string, pos: number): boolean {
	let inside = false
	for (let i = 0; i < pos && i < src.length; i++) {
		if (!inside && src.startsWith('{{ref:', i)) {
			const end = src.indexOf('}}', i + 6)
			if (end === -1) break
			i = end + 1
			continue
		}
		if (src[i] === '\\' && inside) {
			i++
			continue
		}
		if (!inside) {
			const commentTo = blockCommentEnd(src, i)
			if (commentTo !== null) {
				if (commentTo >= pos) return false
				i = commentTo - 1
				continue
			}
		}
		if (src[i] === '"') inside = !inside
	}
	return inside
}

function inRef(src: string, index: number): boolean {
	const start = src.lastIndexOf('{{ref:', index)
	if (start < 0) return false
	const end = src.indexOf('}}', start + 6)
	return end !== -1 && index >= start && index < end + 2
}

type Frame = { ch: '(' | '['; at: number; line: number }

function scanOpen(src: string, pos: number): Frame[] {
	const stack: Frame[] = []
	let line = 0
	for (let i = 0; i < pos && i < src.length; i++) {
		if (src.startsWith('{{ref:', i)) {
			const end = src.indexOf('}}', i + 6)
			if (end === -1) break
			line += src.slice(i, end + 2).split('\n').length - 1
			i = end + 1
			continue
		}
		const commentTo = blockCommentEnd(src, i)
		if (commentTo !== null) {
			const stop = Math.min(commentTo, pos)
			line += src.slice(i, stop).split('\n').length - 1
			if (commentTo >= pos) break
			i = commentTo - 1
			continue
		}
		if (src[i] === '"') {
			i++
			while (i < pos && i < src.length) {
				if (src[i] === '\\' && i + 1 < src.length) {
					i += 2
					continue
				}
				if (src[i] === '"') break
				if (src[i] === '\n') line++
				i++
			}
			continue
		}
		const ch = src[i]
		if (ch === '\n') line++
		else if (ch === '(' || ch === '[') stack.push({ ch, at: i, line })
		else if ((ch === ')' || ch === ']') && stack.length) {
			const top = stack[stack.length - 1]
			if ((ch === ')' && top.ch === '(') || (ch === ']' && top.ch === '[')) {
				stack.pop()
			}
		}
	}
	return stack
}

function matchForward(src: string, opener: number): number {
	const open = src[opener]
	const close = open === '(' ? ')' : ']'
	let depth = 0
	for (let i = opener; i < src.length; i++) {
		if (src.startsWith('{{ref:', i)) {
			const end = src.indexOf('}}', i + 6)
			if (end === -1) return -1
			i = end + 1
			continue
		}
		const commentTo = blockCommentEnd(src, i)
		if (commentTo !== null) {
			i = commentTo - 1
			continue
		}
		if (src[i] === '"') {
			i++
			while (i < src.length) {
				if (src[i] === '\\' && i + 1 < src.length) {
					i += 2
					continue
				}
				if (src[i] === '"') break
				i++
			}
			continue
		}
		if (src[i] === open) depth++
		else if (src[i] === close) {
			depth--
			if (depth === 0) return i
		}
	}
	return -1
}

/** Innermost `(` or `[` that opened on the same line as `pos`. */
function openerOnLine(src: string, pos: number): Frame | null {
	const line = src.slice(0, pos).split('\n').length - 1
	return (
		scanOpen(src, pos)
			.slice()
			.reverse()
			.find((frame) => frame.line === line) ?? null
	)
}

function mateOf(src: string, index: number): number {
	const ch = src[index]
	if (ch === '(' || ch === '[') return matchForward(src, index)
	if (ch === ')' || ch === ']') {
		const want = ch === ')' ? '(' : '['
		const stack = scanOpen(src, index)
		for (let i = stack.length - 1; i >= 0; i--) {
			if (stack[i].ch === want) return stack[i].at
		}
	}
	return -1
}

function isBracket(ch: string | undefined): boolean {
	return ch === '(' || ch === ')' || ch === '[' || ch === ']'
}

/**
 * Text and caret for inserting a function name.
 * A name that already has `()` keeps that pair. A bare name gets a new pair.
 * `cursor` is an index in the source after the replacement.
 */
export function functionInsert(
	source: string,
	from: number,
	to: number,
	name: string,
	needsArgs: boolean,
): { text: string; cursor: number } {
	const fresh = name + '()'
	const inside = from + name.length + (needsArgs ? 1 : 2)
	if (from === to) return { text: fresh, cursor: inside }
	let open = to
	while (open < source.length && isSpace(source[open])) open++
	if (
		source[open] !== '(' ||
		inString(source, open) ||
		inFormulaComment(source, open)
	) {
		return { text: fresh, cursor: inside }
	}
	const shift = name.length - (to - from)
	const close = matchForward(source, open)
	if (!needsArgs && close >= 0) return { text: name, cursor: close + shift + 1 }
	return { text: name, cursor: open + shift + 1 }
}

/** The bracket next to the caret and its match, or null when it has none. */
export function bracketPair(src: string, caret: number): [number, number] | null {
	const pick = (index: number) =>
		index >= 0 &&
		index < src.length &&
		isBracket(src[index]) &&
		!inString(src, index) &&
		!inRef(src, index)
	const index = pick(caret - 1) ? caret - 1 : pick(caret) ? caret : -1
	if (index < 0) return null
	const mate = mateOf(src, index)
	if (mate < 0) return null
	return index < mate ? [index, mate] : [mate, index]
}

/**
 * Indent of a new line at `pos`. One deeper than an opener on this line,
 * otherwise the same indent as the line the caret is on. A line that is
 * only a closing bracket lines up with the bracket that opened it.
 */
export function lineIndent(src: string, pos: number): number {
	const lineStart = lineStartAt(src, pos)
	const current = lineTabs(src, pos)
	const open = openerOnLine(src, pos)
	if (open) return lineTabs(src, open.at) + 1
	const content = src.slice(lineStart, pos).trim()
	if (
		(content === ')' || content === ']') &&
		(src[pos - 1] === ')' || src[pos - 1] === ']')
	) {
		const at = mateOf(src, pos - 1)
		if (at >= 0) return lineTabs(src, at)
	}
	return current
}

function splitCall(
	src: string,
	at: number,
): { closer: number; text: string; cursor: number } | null {
	const open = openerOnLine(src, at)
	if (!open) return null
	const closer = matchForward(src, open.at)
	if (closer < 0 || closer < at) return null
	if (src.slice(at, closer).includes('\n')) return null
	const level = lineTabs(src, open.at)
	const inner = '\n' + FORMULA_INDENT.repeat(level + 1)
	const between = src.slice(at, closer)
	const tail = '\n' + FORMULA_INDENT.repeat(level)
	return { closer, text: inner + between + tail, cursor: inner.length }
}

function indentWidth(line: string): number {
	let i = 0
	while (i < line.length) {
		if (line[i] === '\t') i++
		else if (line.startsWith(LEGACY_INDENT, i)) i += LEGACY_INDENT.length
		else break
	}
	return i
}

function atIndent(line: string, levels: number): string {
	return FORMULA_INDENT.repeat(Math.max(0, levels)) + line.slice(indentWidth(line))
}

function startsInIndent(src: string, index: number): boolean {
	return src.slice(lineStartAt(src, index), index).trim() === ''
}

function isSpace(ch: string | undefined): boolean {
	return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r'
}

/** The closer is already the only character on its line. */
function closerAlone(src: string, closer: number): boolean {
	const lineStart = lineStartAt(src, closer)
	const lineEnd = src.indexOf('\n', closer)
	const line = src.slice(lineStart, lineEnd < 0 ? src.length : lineEnd).trim()
	return line === src[closer]
}

/**
 * The match of the opener on the selection's line, when it trails the
 * selection. Whitespace before it is not part of the body. A closer that
 * is already alone on its line is left where it is.
 */
function trailingCloser(
	src: string,
	start: number,
	end: number,
): { closer: number; bodyEnd: number; level: number } | null {
	const open = openerOnLine(src, start)
	if (!open) return null
	const closer = matchForward(src, open.at)
	if (closer < start) return null
	if (closerAlone(src, closer)) return null
	let last = end - 1
	while (last >= start && isSpace(src[last])) last--
	const included = last === closer
	const follows =
		closer >= end &&
		!src.slice(end, closer).includes('\n') &&
		src.slice(end, closer).trim() === ''
	if (!included && !follows) return null
	let bodyEnd = Math.min(end, closer)
	while (bodyEnd > start && isSpace(src[bodyEnd - 1])) bodyEnd--
	return { closer, bodyEnd, level: lineTabs(src, open.at) }
}

function indentBody(
	src: string,
	start: number,
	body: string,
	target: number,
	delta: number,
): string {
	if (body.length === 0) return FORMULA_INDENT.repeat(Math.max(0, target))
	const lines = body.split('\n')
	const inIndent = startsInIndent(src, start)
	return lines
		.map((line, index) => {
			if (index === 0) {
				if (inIndent) return atIndent(line, target)
				return FORMULA_INDENT.repeat(Math.max(0, target)) + line
			}
			if (delta > 0) return FORMULA_INDENT.repeat(delta) + line
			if (delta < 0) return atIndent(line, lineTabs(line, 0) + delta)
			return line
		})
		.join('\n')
}

/**
 * Move a selection onto the following line and keep every character.
 * The line break takes the indent `lineIndent` would give a caret there.
 * When that is deeper than the line the selection starts on, the same
 * extra levels land on every selected line. A closer that trails the
 * selection drops to the next line, at the opener's indent.
 */
function newlineSelection(src: string, start: number, end: number): SourceEdit {
	const existing = lineTabs(src, start)
	const target = lineIndent(src, start)
	const delta = target - existing
	const trail = trailingCloser(src, start, end)
	const bodyEnd = trail ? trail.bodyEnd : end
	const indented = indentBody(src, start, src.slice(start, bodyEnd), target, delta)
	if (!trail) {
		const text = '\n' + indented
		return edit(start, end, text, start + 1, start + text.length)
	}
	const text = '\n' + indented + '\n' + FORMULA_INDENT.repeat(trail.level)
	if (src.slice(start, bodyEnd).length === 0) {
		const cursor = start + 1 + Math.max(0, target)
		return edit(start, trail.closer, text, cursor)
	}
	return edit(start, trail.closer, text, start + 1, start + 1 + indented.length)
}

export function newlineEdit(src: string, from: number, to: number): SourceEdit {
	const start = Math.min(from, to)
	const end = Math.max(from, to)
	if (start !== end) return newlineSelection(src, start, end)
	const split = splitCall(src, start)
	if (split) {
		return edit(start, split.closer, split.text, start + split.cursor)
	}
	const tabs = FORMULA_INDENT.repeat(lineIndent(src, start))
	const text = '\n' + tabs
	return edit(start, end, text, start + text.length)
}

function shiftFor(
	lineStart: number,
	unit: string,
	pos: number,
	dir: 1 | -1,
): number {
	if (dir > 0) return lineStart <= pos ? FORMULA_INDENT.length : 0
	if (!unit || pos <= lineStart) return 0
	if (pos >= lineStart + unit.length) return -unit.length
	return lineStart - pos
}

/** Tab indents every selected line. Shift-Tab removes one level. */
export function indentEdit(
	src: string,
	from: number,
	to: number,
	dir: 1 | -1,
): SourceEdit {
	const selFrom = Math.min(from, to)
	const selTo = Math.max(from, to)
	const start = lineStartAt(src, selFrom)
	const end = selTo
	let out = ''
	let pos = start
	let fromShift = 0
	let toShift = 0
	const lines = src.slice(start, end).split('\n')
	lines.forEach((line, index) => {
		if (index > 0) out += '\n'
		const lineStart = pos
		const unit = leadingUnit(line)
		if (dir > 0) out += FORMULA_INDENT + line
		else if (unit) out += line.slice(unit.length)
		else out += line
		fromShift += shiftFor(lineStart, unit, selFrom, dir)
		toShift += shiftFor(lineStart, unit, selTo, dir)
		pos += line.length + 1
	})
	const cursor = Math.max(start, selFrom + fromShift)
	const cursorEnd = Math.max(start, selTo + toShift)
	return edit(start, end, out, Math.min(cursor, cursorEnd), Math.max(cursor, cursorEnd))
}

const PAIRS: Record<string, string> = { '(': ')', '[': ']', '"': '"' }

/** Characters that can follow a finished value. */
const AUTO_CLOSE_BEFORE = ')].,?:=><&|+*/%'

/** True when a value sits to the left of `pos`, so a following `-` is subtraction. */
function valueBefore(src: string, pos: number): boolean {
	let i = pos - 1
	while (i >= 0 && isSpace(src[i])) i--
	if (i < 0) return false
	const ch = src[i]
	return /[A-Za-z0-9_]/.test(ch) || ch === ')' || ch === ']' || ch === '"' || ch === '}'
}

/**
 * A collapsed caret grows a pair at the end of the formula, before
 * whitespace, and before a character that can follow a finished value.
 * Directly before the start of a value, the typed bracket or quote stands alone.
 */
function canAutoClose(src: string, pos: number): boolean {
	if (pos >= src.length || isSpace(src[pos])) return true
	const next = src[pos]
	if (AUTO_CLOSE_BEFORE.includes(next)) return true
	if (next === '!' && src[pos + 1] === '=') return true
	if (next === '-' && valueBefore(src, pos)) return true
	return false
}

/** Wrap a selection, or insert an empty pair and leave the caret inside. */
export function pairEdit(
	src: string,
	from: number,
	to: number,
	open: '(' | '[' | '"',
): SourceEdit | null {
	const start = Math.min(from, to)
	const end = Math.max(from, to)
	if (inString(src, start) || inFormulaComment(src, start) || inRef(src, start)) return null
	if (start === end && !canAutoClose(src, start)) return null
	const close = PAIRS[open]
	const selected = src.slice(start, end)
	return edit(start, end, open + selected + close, start + 1, start + 1 + selected.length)
}

/** Delete both sides of an empty () [] or "". */
export function breakPair(src: string, pos: number): SourceEdit | null {
	const prev = src[pos - 1]
	const next = src[pos]
	if (prev === '(' && next === ')') return edit(pos - 1, pos + 1, '', pos - 1)
	if (prev === '[' && next === ']') return edit(pos - 1, pos + 1, '', pos - 1)
	if (prev === '"' && next === '"' && inString(src, pos)) {
		return edit(pos - 1, pos + 1, '', pos - 1)
	}
	return null
}

/** Backspace in the leading indent removes one level, tabs or legacy spaces. */
export function backspaceIndent(src: string, pos: number): SourceEdit | null {
	const lineStart = lineStartAt(src, pos)
	const before = src.slice(lineStart, pos)
	if (!before || before.trim() !== '') return null
	const unit =
		before.endsWith('\t') ? '\t'
		: before.endsWith(LEGACY_INDENT) ? LEGACY_INDENT
		: ''
	if (!unit) return null
	return edit(pos - unit.length, pos, '', pos - unit.length)
}

/**
 * Typing a closer as the first character on an over-indented line
 * pulls that line back to the opener, then inserts the closer.
 */
export function dedentCloser(
	src: string,
	pos: number,
	ch: ')' | ']',
): SourceEdit | null {
	if (inString(src, pos)) return null
	const lineStart = lineStartAt(src, pos)
	const prefix = src.slice(lineStart, pos)
	if (prefix.length > 0 && prefix.trim() !== '') return null
	const open = ch === ')' ? '(' : '['
	const stack = scanOpen(src, pos)
	let opener = -1
	for (let i = stack.length - 1; i >= 0; i--) {
		if (stack[i].ch === open) {
			opener = stack[i].at
			break
		}
	}
	if (opener < 0) return null
	if (lineTabs(src, pos) <= lineTabs(src, opener)) return null
	const target = FORMULA_INDENT.repeat(lineTabs(src, opener))
	return edit(lineStart, pos, target + ch, lineStart + target.length + 1)
}

/** The typed closer is already there, so the caret steps over it. */
export function closesPair(src: string, pos: number, ch: string): boolean {
	if (src[pos] !== ch) return false
	if (ch === '"') return inString(src, pos)
	return ch === ')' || ch === ']'
}
