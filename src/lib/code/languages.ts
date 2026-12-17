/**
 * A code file's language and colors, for the source editor's `language`. Each language pack loads
 * with `import()` the first time a file of its kind opens, so a Writer that never opens a `.py`
 * never downloads Python. Colors are the syntax tokens (`--parasol-code-syntax-*`, Settings ›
 * Appearance › Syntax theme); the four Writer adds fall back to the kit's six under Match App Theme.
 */
import type { Extension } from '@codemirror/state'
import { HighlightStyle, StreamLanguage, syntaxHighlighting, type StreamParser } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'

const v = (slot: string, fallback: string) => `var(--parasol-code-syntax-${slot}, ${fallback})`
const KEYWORD = v('keyword', 'var(--foreground)')
const TITLE = v('title', 'var(--foreground)')

export const codeHighlight = HighlightStyle.define([
	{ tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.moduleKeyword], color: KEYWORD },
	{ tag: [t.string, t.special(t.string), t.regexp, t.inserted], color: v('string', 'var(--foreground)') },
	{ tag: [t.number, t.bool, t.null, t.atom, t.unit, t.escape, t.character], color: v('number', 'var(--foreground)') },
	{ tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: v('comment', 'var(--muted-foreground)'), fontStyle: 'italic' },
	{ tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName)), t.heading, t.macroName], color: TITLE },
	{ tag: [t.propertyName, t.attributeName, t.labelName], color: v('attr', 'var(--foreground)') },
	{ tag: [t.typeName, t.className, t.namespace, t.standard(t.variableName), t.self], color: v('type', TITLE) },
	{ tag: [t.definition(t.variableName), t.special(t.variableName), t.local(t.variableName)], color: v('variable', 'var(--foreground)') },
	{ tag: [t.operator, t.derefOperator, t.compareOperator, t.arithmeticOperator, t.logicOperator, t.punctuation, t.separator, t.bracket], color: v('operator', 'var(--muted-foreground)') },
	{ tag: [t.tagName, t.angleBracket], color: v('tag', KEYWORD) },
	{ tag: [t.meta, t.processingInstruction, t.documentMeta], color: 'var(--muted-foreground)' },
	{ tag: t.deleted, color: KEYWORD },
	{ tag: t.invalid, textDecoration: 'underline wavy' },
	{ tag: t.strong, fontWeight: '600' },
	{ tag: t.emphasis, fontStyle: 'italic' },
	{ tag: [t.link, t.url], color: v('attr', 'var(--foreground)'), textDecoration: 'underline' },
])

const legacy = (parser: StreamParser<unknown>) => StreamLanguage.define(parser)

/** Each extension's language, loaded on demand. */
const LOADERS: Record<string, () => Promise<Extension>> = {
	js: () => import('@codemirror/lang-javascript').then((m) => m.javascript()),
	jsx: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ jsx: true })),
	ts: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ typescript: true })),
	tsx: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ typescript: true, jsx: true })),
	json: () => import('@codemirror/lang-json').then((m) => m.json()),
	css: () => import('@codemirror/lang-css').then((m) => m.css()),
	scss: () => import('@codemirror/legacy-modes/mode/css').then((m) => legacy(m.sCSS as StreamParser<unknown>)),
	less: () => import('@codemirror/legacy-modes/mode/css').then((m) => legacy(m.less as StreamParser<unknown>)),
	html: () => import('@codemirror/lang-html').then((m) => m.html()),
	xml: () => import('@codemirror/lang-xml').then((m) => m.xml()),
	py: () => import('@codemirror/lang-python').then((m) => m.python()),
	rs: () => import('@codemirror/lang-rust').then((m) => m.rust()),
	go: () => import('@codemirror/lang-go').then((m) => m.go()),
	java: () => import('@codemirror/lang-java').then((m) => m.java()),
	kt: () => import('@codemirror/legacy-modes/mode/clike').then((m) => legacy(m.kotlin as StreamParser<unknown>)),
	cs: () => import('@codemirror/legacy-modes/mode/clike').then((m) => legacy(m.csharp as StreamParser<unknown>)),
	cpp: () => import('@codemirror/lang-cpp').then((m) => m.cpp()),
	php: () => import('@codemirror/lang-php').then((m) => m.php()),
	rb: () => import('@codemirror/legacy-modes/mode/ruby').then((m) => legacy(m.ruby as StreamParser<unknown>)),
	swift: () => import('@codemirror/legacy-modes/mode/swift').then((m) => legacy(m.swift as StreamParser<unknown>)),
	lua: () => import('@codemirror/legacy-modes/mode/lua').then((m) => legacy(m.lua as StreamParser<unknown>)),
	sql: () => import('@codemirror/lang-sql').then((m) => m.sql()),
	yaml: () => import('@codemirror/lang-yaml').then((m) => m.yaml()),
	toml: () => import('@codemirror/legacy-modes/mode/toml').then((m) => legacy(m.toml as StreamParser<unknown>)),
	ini: () => import('@codemirror/legacy-modes/mode/properties').then((m) => legacy(m.properties as StreamParser<unknown>)),
	sh: () => import('@codemirror/legacy-modes/mode/shell').then((m) => legacy(m.shell as StreamParser<unknown>)),
	dockerfile: () => import('@codemirror/legacy-modes/mode/dockerfile').then((m) => legacy(m.dockerFile as StreamParser<unknown>)),
	diff: () => import('@codemirror/legacy-modes/mode/diff').then((m) => legacy(m.diff as StreamParser<unknown>)),
}
const SAME: Record<string, string> = {
	mjs: 'js', cjs: 'js', mts: 'ts', cts: 'ts', jsonc: 'json', htm: 'html', svelte: 'html', vue: 'html',
	c: 'cpp', h: 'cpp', cc: 'cpp', hpp: 'cpp', yml: 'yaml', bash: 'sh', zsh: 'sh', env: 'sh', patch: 'diff',
}

/** The source editor's `language` for an extension: its language (if any) and the code colors. */
export async function codeLanguage(ext: string): Promise<Extension> {
	const load = LOADERS[SAME[ext] ?? ext]
	const lang: Extension = load ? await load().catch((): Extension => []) : []
	return [lang, syntaxHighlighting(codeHighlight)]
}
