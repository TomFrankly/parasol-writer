<!--
  @component
  Markup mode's toolbar and tools (dev builds only). Mounted by `mountMarkup` in a root of its own
  over the app; an app uses MarkupMode, which mounts it while markup mode is on. A toolbar you can
  drag anywhere, with five tools:
  - Text: click any words in the app and type over them in place.
  - Inspect: click a part to see every word it carries, tooltips and labels included, with where
    it comes from in the source, and change any of them.
  - Tips: every tooltip on screen shows at once. Click one to bring it to the front and change its
    words or pin a note to it; click a control without one to add one.
  - Note: click a part and say what should change.
  - Style: click a part to restyle it as you watch, in a design app's property panel (StylePanel):
    every CSS property in groups (Layout, Size, Spacing, Position, Typography, Fill, Border,
    Effects, Overflow), any other one by search, a number scrubbed by dragging its name. The
    change shows on every part its tag makes, as a change to that tag would.
  Duplicate (⌘D, or its button in Inspect and Style) puts a copy of the picked part right after it,
  its words selected to type over: a new element for the source, a mark of its own.
  While a tool is on, clicks pick instead of reaching the app; hold Option (Alt) to use the app, or
  press Esc to put the tool down. Copy Prompt puts every mark on the clipboard as one prompt.
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { ParasolIcon } from '@parasolui/ui/icon';
	import { Button } from '@parasolui/ui/button';
	import { shellTooltip, shellTipped, ShellTooltipHost } from '@parasolui/ui/desktop';
	import { announce } from '@parasolui/ui/a11y';
	import { isMacOs, matchesShortcut } from '@parasolui/ui/shortcut-keys';
	import StylePanel from './StylePanel.svelte';
	import { autoMargin, declaredProps, hasText, renderedFamily, rgbToHex } from './computed';
	import { GROUPED, defOf, withChange, type Styling } from './style-props';
	import { describe, sourceOf, type Source } from './source';
	import { KIND_LABEL, fieldsOf, hasCopy, isCopyText, isOwnUi, quoteOf, readField, setAttr, textField, tipOf, writeField, type Field } from './fields';
	import { copyText as copyWords, copyWordsNode, keepEdits, markBlank } from './live';
	import { insertLine, type InsertLine } from '@parasolui/ui/drag';
	import { edgeAt, type InsertEdge } from './insert-edge';
	import { layoutTips } from './tip-layout';
	import { markKind, report, summary } from './report';
	import { COPY_ATTR, followMarkup, markup, markupConfig, newId, saveMarkup, sendSettings, setMarkup, withoutMark, type Mark, type SentMark, type Tool } from './state.svelte';
	import { chainLabel, pickOf, type Pick } from './pick';
	import { snapshotOf } from './snapshot';
	import { dropShot, putShot } from './shots';
	import { STATE_LABEL, clearSent, followAgent, sendMarks, waiting } from './send.svelte';
	import SendSettings from './SendSettings.svelte';

	/** The root markup is mounted in: its own tooltips show for the controls inside it. */
	let { host }: { host: HTMLElement } = $props();

	type Box = { left: number; top: number; width: number; height: number };
	type IconName = string;

	/** The tools show only their icons; a tool's tooltip names it and its key, as a design app's do. */
	const TOOLS: { id: Tool; label: string; key: string; icon: IconName }[] = [
		{ id: 'text', label: 'Text', key: 'T', icon: 'lucide:type' },
		{ id: 'inspect', label: 'Inspect', key: 'I', icon: 'lucide:scan-search' },
		{ id: 'tips', label: 'Tooltips', key: 'P', icon: 'lucide:message-square' },
		{ id: 'note', label: 'Note', key: 'N', icon: 'lucide:sticky-note' },
		{ id: 'style', label: 'Style', key: 'S', icon: 'lucide:paintbrush' }
	];
	/** A pressed toggle (the tool in hand, Bold on) shows as the kit's open-menu fill. */
	const PRESSED = 'aria-pressed:bg-(--parasol-tint-active) aria-pressed:text-foreground';
	/** Duplicate's shortcut, as Figma and Notion have it. */
	const DUPLICATE_KEYS = isMacOs() ? ['⌘', 'D'] : ['Ctrl', 'D'];
	const PANEL_W = 340;
	const EDGE = 8;
	/** The Style panel's own cap, below the window's height less its margins. */
	const STYLE_MAX_H = 900;

	const live = keepEdits(() => markup.marks);

	let hover = $state<{ box: Box; label: string } | null>(null);
	/** Holding Option lets clicks through to the app. */
	let passing = $state(false);
	/** Bumped when the page moves, so pins and boxes follow. */
	let tickN = $state(0);

	// Text tool: the words being typed over, in place.
	// Typing in a copy Duplicate made changes that duplicate mark (`copyId`); in one just made
	// (`fresh`), Esc takes the copy away again.
	let editing = $state<{ field: Field; value: string; start: string; from: string; box: Box; style: string; copyId?: string; fresh?: boolean } | null>(null);
	let editor = $state<HTMLTextAreaElement | null>(null);

	// Inspect tool: the part being looked at and its fields.
	let inspecting = $state<{ el: Element; fields: Field[]; values: string[]; source: Source | null } | null>(null);

	// Style tool: the part being restyled, what it looked like before, and what it has now.
	let styling = $state<Styling | null>(null);
	/**
	 * A value in markup's panels is being dragged (a number scrubbed, a color picked on its pad): the
	 * ring and pins over the page fade out until the pointer lets go, so the part shows as it really
	 * looks while it changes (a radius, a fill).
	 */
	let scrubbing = $state(false);
	$effect(() => {
		if (!styling) return;
		let press: { x: number; y: number; id: number } | null = null;
		const down = (e: PointerEvent) => {
			if (e.button === 0 && e.target instanceof Node && host.contains(e.target)) press = { x: e.clientX, y: e.clientY, id: e.pointerId };
		};
		const move = (e: PointerEvent) => {
			if (press && e.pointerId === press.id && !scrubbing && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 3) scrubbing = true;
		};
		const up = (e: PointerEvent) => {
			if (!press || e.pointerId !== press.id) return;
			press = null;
			scrubbing = false;
		};
		const opts = { capture: true, passive: true };
		addEventListener('pointerdown', down, opts);
		addEventListener('pointermove', move, opts);
		addEventListener('pointerup', up, opts);
		addEventListener('pointercancel', up, opts);
		return () => {
			removeEventListener('pointerdown', down, opts);
			removeEventListener('pointermove', move, opts);
			removeEventListener('pointerup', up, opts);
			removeEventListener('pointercancel', up, opts);
			scrubbing = false;
		};
	});
	/** Where the styled part was when its panel opened (or the page last moved): the panel stays put while the part grows. */
	let styleAnchor = $state<Box | null>(null);
	let stylePanelH = $state(0);
	/** Where the Style panel was dragged to; null while it sits by its part. */
	let styleAt = $state<{ x: number; y: number } | null>(null);
	$effect(() => {
		if (!styling) styleAt = null;
	});
	/** Drags the Style panel by its header (not its buttons), anywhere in the window. */
	function dragStyle(e: PointerEvent) {
		if (e.button !== 0 || (e.target instanceof Element && e.target.closest('button'))) return;
		const panel = (e.currentTarget as HTMLElement).closest<HTMLElement>('[data-testid="markup-style"]');
		if (!panel) return;
		e.preventDefault();
		const r = panel.getBoundingClientRect();
		const dx = e.clientX - r.left;
		const dy = e.clientY - r.top;
		const handle = e.currentTarget as HTMLElement;
		handle.setPointerCapture(e.pointerId);
		const move = (m: PointerEvent) => {
			styleAt = { x: Math.min(Math.max(EDGE, m.clientX - dx), vw - r.width - EDGE), y: Math.min(Math.max(EDGE, m.clientY - dy), vh - 40) };
		};
		const up = () => {
			handle.removeEventListener('pointermove', move);
			handle.removeEventListener('pointerup', up);
			handle.removeEventListener('pointercancel', up);
		};
		handle.addEventListener('pointermove', move);
		handle.addEventListener('pointerup', up);
		handle.addEventListener('pointercancel', up);
	}

	// Note tool: the note being written, new or one already pinned.
	let noting = $state<{ el: Element | null; id: string | null; text: string; box: Box; tip?: string; pick?: Pick; shot?: Promise<Blob | null>; shotUrl?: string; inner?: Element[]; was?: Mark } | null>(null);
	/** The Note and Inspect panels' drawn heights, so they're placed by their real size as their fields grow. */
	let notePanelH = $state(0);
	let inspectPanelH = $state(0);

	// Tips tool: the tooltip being written, an existing one or a new one.
	let tipEdit = $state<{ el: Element; attr: string; from: string; value: string; start: string; markId: string | null } | null>(null);
	/** Tips brought to the front, last on top. */
	let tipOrder = $state<Element[]>([]);
	/** The part whose tip the pointer is over, outlined. */
	let tipHover = $state<Element | null>(null);
	/** Each tip's measured size, for laying them out apart. */
	const tipSizes = new SvelteMap<Element, { w: number; h: number }>();

	let toolbar = $state<HTMLDivElement | null>(null);
	let dragging = $state(false);
	let vw = $state(innerWidth);
	let vh = $state(innerHeight);

	/** A short word on what just happened ("Copied 3 marks"), shown by the toolbar for a moment. */
	let flash = $state<string | null>(null);
	let flashTimer: ReturnType<typeof setTimeout> | undefined;
	function say(text: string) {
		flash = text;
		announce(text);
		clearTimeout(flashTimer);
		flashTimer = setTimeout(() => (flash = null), 2200);
	}

	$effect(() => {
		JSON.stringify(markup.marks);
		saveMarkup();
		live.refresh();
	});

	/** Shown by the toolbar for as long as it's true, not for a moment. */
	const NOT_SAVED = 'This browser couldn’t save your marks. Copy them before you close the page.';
	const notSaved = $derived(markup.unsaved && markup.marks.length > 0);
	$effect(() => {
		if (notSaved) announce(NOT_SAVED, { assertive: true });
	});

	const boxOf = (r: DOMRect): Box => ({ left: r.left, top: r.top, width: r.width, height: r.height });

	function textRect(node: Text): DOMRect {
		const range = document.createRange();
		range.selectNodeContents(node);
		return range.getBoundingClientRect();
	}

	/** The words under the pointer, if it's really over them (not just near the end of a line). */
	function textAt(x: number, y: number): Text | null {
		const range = document.caretRangeFromPoint?.(x, y);
		const node = range?.startContainer ?? null;
		if (!isCopyText(node)) return null;
		const r = document.createRange();
		r.selectNodeContents(node);
		for (const rect of r.getClientRects()) {
			if (x >= rect.left - 2 && x <= rect.right + 2 && y >= rect.top - 2 && y <= rect.bottom + 2) return node;
		}
		return null;
	}

	/** The nearest part under the pointer that carries words of its own. */
	function partAt(x: number, y: number): Element | null {
		const under = document.elementFromPoint(x, y);
		if (!under || isOwnUi(under) || under === document.documentElement || under === document.body) return null;
		let el: Element | null = under;
		for (let i = 0; el && i < 6 && el !== document.body; i++, el = el.parentElement) if (hasCopy(el)) return el;
		return under;
	}

	const sourceLabel = (s: Source | null) => (s ? s.at.replace(/:\d+$/, '') : 'no source (built by a library)');

	function hoverAt(x: number, y: number) {
		if (!markup.tool || passing) return (hover = null);
		if (markup.tool === 'text') {
			const t = textAt(x, y);
			if (t) return (hover = { box: boxOf(textRect(t)), label: sourceLabel(sourceOf(t)) });
		}
		const el = markup.tool === 'tips' ? controlAt(x, y) : markup.tool === 'note' ? elementAt(x, y) : partAt(x, y);
		hover = el ? { box: boxOf(el.getBoundingClientRect()), label: hoverLabel(el) } : null;
	}

	/** The element itself under the pointer (the Note tool picks exactly what's under it). */
	function elementAt(x: number, y: number): Element | null {
		const under = document.elementFromPoint(x, y);
		return !under || isOwnUi(under) || under === document.documentElement || under === document.body ? null : under;
	}

	/** What the hover box says: the part, the components it sits in, and its source line. */
	function hoverLabel(el: Element): string {
		const p = pickOf(el);
		const chain = chainLabel(p.chain.slice(0, -1), 3);
		return [describe(el), chain, p.source ?? sourceLabel(sourceOf(el))].filter(Boolean).join(' · ');
	}

	// ——— Marks ———

	const TIP_ATTRS = ['shellTooltip', 'title', 'data-tip'];
	const sameAttr = (a?: string, b?: string) => a === b || (!!a && !!b && TIP_ATTRS.includes(a) && TIP_ATTRS.includes(b));

	/** The edit already made to this field, if any, found by where it is and what it says now. */
	function markFor(f: Field, now: string): Mark | undefined {
		return markup.marks.find((m) => m.kind === 'edit' && m.at === (f.source?.at ?? null) && sameAttr(m.attr, f.attr) && m.to === now);
	}

	async function findLives(m: Mark) {
		if (!markupConfig.find) return;
		try {
			const res = await fetch(`${markupConfig.find}?q=${encodeURIComponent(m.from ?? '')}`);
			if (!res.ok) return;
			const lives: string[] = await res.json();
			const current = markup.marks.find((x) => x.id === m.id);
			if (current) current.lives = lives;
		} catch {
			// Only the dev server answers; without it the note just leaves this out.
		}
	}

	/** Records a field's new words (or drops the mark when they're back to the original). */
	function setField(f: Field, from: string, to: string) {
		writeField(f, to);
		const at = f.source?.at ?? null;
		const i = markup.marks.findIndex((m) => m.kind === 'edit' && m.at === at && sameAttr(m.attr, f.attr) && m.from === from);
		if (to === from) {
			if (i >= 0) markup.marks.splice(i, 1);
			return;
		}
		if (i >= 0) {
			markup.marks[i].to = to;
			return;
		}
		const mark: Mark = {
			id: newId(),
			kind: 'edit',
			field: f.kind,
			attr: f.attr,
			from,
			to,
			element: f.element,
			at,
			usedFrom: f.source?.usedFrom ?? [],
			created: new Date().toISOString()
		};
		markup.marks.push(mark);
		live.pin(mark.id, f.node);
		void findLives(mark);
	}

	function removeMark(id: string) {
		const next = withoutMark(markup.marks, id);
		if (next.length !== markup.marks.length) markup.marks = next;
		if (noting?.id === id) noting = null;
		if (editing?.copyId && !next.some((m) => m.id === editing!.copyId)) editing = null;
		void dropShot(id);
	}

	// ——— Duplicate ———

	/** The duplicate mark whose copy holds `node`, when it's in one. */
	function copyMarkOf(node: Node): Mark | undefined {
		const id = (node instanceof Element ? node : node.parentElement)?.closest(`[${COPY_ATTR}]`)?.getAttribute(COPY_ATTR);
		return id ? markup.marks.find((m) => m.id === id && m.kind === 'duplicate') : undefined;
	}

	/** New words in a copy: its duplicate mark carries them. */
	function typeInCopy(node: Text, value: string, mark: Mark) {
		writeField({ node }, value);
		const copy = live.copyOf(mark.id);
		if (copy) {
			mark.to = copyWords(copy);
			markBlank(copy);
		}
	}

	/** The part the words being typed sit in: the nearest one that isn't inline (a paragraph, an item). */
	function blockOf(node: Node): Element | null {
		for (let el = node.parentElement; el && el !== document.body; el = el.parentElement) {
			if (el.hasAttribute(COPY_ATTR) || getComputedStyle(el).display !== 'inline') return el;
		}
		return null;
	}

	/** What Duplicate copies: the part open in Inspect or Style, or the one the words being typed sit in. */
	function duplicateTarget(): Element | null {
		if (inspecting) return inspecting.el;
		if (styling) return styling.el;
		if (editing) return blockOf(editing.field.node);
		return null;
	}

	/**
	 * Puts a copy of `target` right after it, its words selected to type over. `blank`: an empty
	 * copy to type into (the insert line's); `before`: it goes right before `target` instead.
	 */
	function duplicate(target: Element, { blank = false, before = false } = {}): void {
		closeAll();
		// A part inside a copy: the copy is what's duplicated, and the new one goes after it.
		const root = target.closest(`[${COPY_ATTR}]`);
		const source = root ? copyMarkOf(root) : undefined;
		const el = source && root ? root : target;
		const text = copyWords(el);
		const s = source ? null : sourceOf(el);
		const mark: Mark = {
			id: newId(),
			kind: 'duplicate',
			from: text,
			to: blank ? '' : text,
			element: source?.element ?? describe(el),
			at: source ? source.at : (s?.at ?? null),
			usedFrom: source ? [...source.usedFrom] : (s?.usedFrom ?? []),
			quote: source ? source.quote : text.slice(0, 40),
			...(source ? { after: source.id } : {}),
			...(before ? { before: true } : {}),
			...(source?.pick ? { pick: $state.snapshot(source.pick) } : source ? {} : { pick: pickOf(el) }),
			created: new Date().toISOString()
		};
		const copy = live.copy(mark, el);
		markup.marks.push(mark);
		say(blank ? (before ? 'Added a part above' : 'Added a part below') : 'Duplicated');
		const words = blank ? copyWordsNode(copy) : null;
		if (words) return void startEdit(words, true);
		const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
		for (let t = walker.nextNode(); t; t = walker.nextNode()) if (isCopyText(t)) return void startEdit(t, true);
		inspect(copy);
	}

	// ——— Text tool ———

	function editorStyle(node: Text): string {
		const cs = getComputedStyle(node.parentElement!);
		return [`font: ${cs.font}`, `letter-spacing: ${cs.letterSpacing}`, `text-transform: ${cs.textTransform}`, `text-align: ${cs.textAlign === 'center' ? 'center' : 'left'}`].join('; ');
	}

	/** Where the words being typed are; an empty copy's are where its block is. */
	function wordsBox(node: Text): Box {
		const r = textRect(node);
		if (r.width || r.height) return boxOf(r);
		return boxOf((blockOf(node) ?? node.parentElement ?? document.body).getBoundingClientRect());
	}

	async function startEdit(node: Text, fresh = false) {
		const field = textField(node);
		const now = field.value;
		const copyId = copyMarkOf(node)?.id;
		editing = { field, value: now, start: now, from: copyId ? now : (markFor(field, now)?.from ?? now), box: wordsBox(node), style: editorStyle(node), copyId, fresh: !!copyId && fresh };
		await tick();
		editor?.focus();
		editor?.select();
	}

	function typeEdit(value: string) {
		if (!editing) return;
		editing.value = value;
		const copyMark = editing.copyId ? markup.marks.find((m) => m.id === editing!.copyId) : undefined;
		if (copyMark) typeInCopy(editing.field.node as Text, value.trim() ? value : editing.start, copyMark);
		else setField(editing.field, editing.from, value.trim() ? value : editing.from);
		editing.box = wordsBox(editing.field.node as Text);
	}

	function endEdit(keep: boolean) {
		if (!editing) return;
		const { copyId, fresh, field, from, start, value } = editing;
		// A new copy goes again on Esc, and a blank one (the insert line's) when nothing was typed in it.
		if (copyId && fresh && (!keep || (!start && !value.trim()))) removeMark(copyId);
		else if (!keep && copyId) typeEdit(start);
		else if (!keep) setField(field, from, start);
		editing = null;
	}

	// ——— Text tool: the insert line ———

	/** The line with a + on the edge of a block of text, and the edge it's on. */
	let line: InsertLine | null = null;
	let lineAt: InsertEdge | null = null;
	let lineSide: boolean | null = null;
	let undressLine: (() => void) | void = undefined;

	function lineHost(node: HTMLElement) {
		const made = insertLine(node, {
			label: 'Add below',
			testid: 'markup-insert-line',
			fixed: true,
			onclick: () => {
				const at = lineAt;
				hideLine();
				if (at?.el.isConnected) duplicate(at.el, { blank: true, before: at.before });
			}
		});
		made.el.style.zIndex = '2147483001';
		line = made;
		return () => {
			if (undressLine) undressLine();
			made.remove();
			line = null;
			lineSide = null;
		};
	}

	function hideLine() {
		lineAt = null;
		line?.hide();
	}

	/** Shows the line on the edge of a block of text near the pointer, with the Text tool on. */
	function showLine(x: number, y: number, target: EventTarget | null) {
		if (!line) return;
		if (target instanceof Node && line.el.contains(target)) return;
		if (markup.tool !== 'text' || passing || dragging || inspecting || noting || tipEdit || styling || isOwnUi(target as Node)) return hideLine();
		const edge = edgeAt(x, y);
		if (!edge) return hideLine();
		lineAt = edge;
		line.show(edge);
		if (lineSide !== edge.before) {
			lineSide = edge.before;
			if (undressLine) undressLine();
			line.button.setAttribute('aria-label', edge.before ? 'Add above' : 'Add below');
			undressLine = shellTooltip(edge.before ? 'Add Above' : 'Add Below')(line.button);
		}
	}

	// ——— Inspect tool ———

	function inspect(el: Element) {
		const fields = fieldsOf(el);
		inspecting = { el, fields, values: fields.map((f) => f.value), source: sourceOf(el) };
		hover = null;
	}

	function typeField(i: number, value: string) {
		if (!inspecting) return;
		const f = inspecting.fields[i];
		const now = readField(f);
		const copyMark = f.kind === 'text' ? copyMarkOf(f.node) : undefined;
		if (copyMark) {
			inspecting.values[i] = value;
			return typeInCopy(f.node as Text, value.trim() ? value : now, copyMark);
		}
		const from = originalOf(f, now) ?? now;
		inspecting.values[i] = value;
		setField(f, from, value.trim() ? value : from);
	}

	/** The field's words before any edit, or null while it has none. */
	const originalOf = (f: Field, now: string) => markFor(f, now)?.from ?? null;

	// ——— Style tool ———

	/** The style mark on this part: by its tag when it has a source, else by the part itself. */
	function styleMarkOf(el: Element, source: Source | null): Mark | undefined {
		return markup.marks.find((m) => m.kind === 'style' && (source ? m.at === source.at : !m.at && live.anchor(m.id) === el));
	}

	/** A property's value on the part as the browser draws it; a color as hex, no fill as `transparent`. */
	function computedOf(el: Element, prop: string) {
		const now = getComputedStyle(el).getPropertyValue(prop).trim();
		// An auto margin computes to the room it takes: show it as the page has it.
		if (autoMargin(el, prop)) return 'auto';
		// A list of colors (a border's four sides) stays as it is.
		if (defOf(prop).kind !== 'color' || /\)\s+\S/.test(now)) return now;
		return /^rgba\([^)]*,\s*0\)$|^transparent$/.test(now) ? 'transparent' : rgbToHex(now);
	}

	function startStyle(el: Element) {
		const source = sourceOf(el);
		const mark = styleMarkOf(el, source);
		const declared = declaredProps(el).filter((p) => !GROUPED.has(p));
		const base: Record<string, string> = {};
		const values: Record<string, string> = {};
		for (const prop of new Set([...GROUPED, ...declared, ...Object.keys(mark?.styles ?? {})])) {
			const now = computedOf(el, prop);
			base[prop] = mark?.styles?.[prop]?.from ?? now;
			values[prop] = mark?.styles?.[prop]?.to ?? now;
		}
		for (const prop of Object.keys(mark?.styles ?? {})) if (!GROUPED.has(prop) && !declared.includes(prop)) declared.push(prop);
		const size = Number.parseFloat(getComputedStyle(el).fontSize) || 16;
		styling = { el, source, base, values, declared, real: renderedFamily(base['font-family']), text: hasText(el), size };
		styleAnchor = boxOf(el.getBoundingClientRect());
		hover = null;
	}

	/**
	 * Tries `value` for `prop` on the part; its value from before (or an empty one) drops the change.
	 * `sides` are the longhands a shorthand covers (padding's four): their own changes go.
	 */
	function setStyle(prop: string, value: string, sides: readonly string[] = []) {
		if (!styling) return;
		const { el, source, base } = styling;
		// A property first touched now: what it was is what the part draws before the change.
		if (base[prop] == null) base[prop] = computedOf(el, prop);
		styling.values[prop] = value;
		let mark = styleMarkOf(el, source);
		const styles = withChange(mark?.styles ?? {}, prop, value, base[prop], sides);
		if (!Object.keys(styles).length) {
			if (mark) removeMark(mark.id);
			return;
		}
		if (!mark) {
			mark = {
				id: newId(),
				kind: 'style',
				styles: {},
				element: describe(el),
				at: source?.at ?? null,
				usedFrom: source?.usedFrom ?? [],
				quote: quoteOf(el),
				created: new Date().toISOString()
			};
			markup.marks.push(mark);
			mark = markup.marks.at(-1)!;
			live.pin(mark.id, el);
		}
		mark.styles = styles;
	}

	function resetStyle() {
		if (!styling) return;
		const mark = styleMarkOf(styling.el, styling.source);
		if (mark) removeMark(mark.id);
		styling.values = { ...styling.base };
	}

	// ——— Note tool ———

	async function startNote(el: Element | null, id: string | null, text = '', tip?: string, inner: Element[] = []) {
		const box = el ? boxOf(el.getBoundingClientRect()) : { left: vw / 2, top: vh / 2, width: 0, height: 0 };
		if (noting?.shotUrl) URL.revokeObjectURL(noting.shotUrl);
		const was = id ? ($state.snapshot(markup.marks.find((m) => m.id === id)) as Mark | undefined) : undefined;
		noting = { el, id, text, box, tip: tip ?? was?.tip, inner, was };
		hover = null;
		// A new note on a part records where it is and takes a picture around it.
		if (el && !id) {
			noting.pick = pickOf(el);
			const shot = snapshotOf(el, { color: getComputedStyle(host).getPropertyValue('--ring').trim() || undefined }).catch((): null => null);
			noting.shot = shot;
			const current = noting;
			void shot.then((b): void => {
				if (b && noting === current) noting.shotUrl = URL.createObjectURL(b);
			});
		}
		await tick();
		document.querySelector<HTMLTextAreaElement>('[data-markup-note]')?.focus();
	}

	/** Moves a new note to the part around its part (or back in to the one it came from). */
	function walkNote(out: boolean) {
		if (!noting?.el || noting.id) return;
		const { el, text, tip, inner = [] } = noting;
		if (out) {
			const parent = el.parentElement;
			if (!parent || parent === document.body || isOwnUi(parent)) return;
			void startNote(parent, null, text, tip, [...inner, el]);
		} else if (inner.length) void startNote(inner.at(-1)!, null, text, tip, inner.slice(0, -1));
	}

	/** Ends a note opened for one pick (⌥⇧I): the Note tool goes down again. */
	function endOnce() {
		if (!markup.once) return;
		markup.once = false;
		markup.tool = null;
		saveMarkup();
	}

	function cancelNote() {
		if (noting?.shotUrl) URL.revokeObjectURL(noting.shotUrl);
		noting = null;
		endOnce();
	}

	/** Esc: a note with something typed in it is kept, as when a click elsewhere puts it away. Cancel is what drops it. */
	function leaveNote() {
		if (!noting?.text.trim() || noting.text === noting.was?.note) return cancelNote();
		saveNote();
		say('Note saved');
	}

	function saveNote() {
		if (!noting) return;
		const text = noting.text.trim();
		if (noting.id) {
			const m = markup.marks.find((x) => x.id === noting!.id);
			if (m && text) m.note = text;
			else if (m) removeMark(m.id);
			// Sent, or removed in another window, while it was being changed: what's typed is a note of its own.
			else if (text && noting.was && text !== noting.was.note) markup.marks.push({ ...noting.was, id: newId(), note: text, shot: undefined, created: new Date().toISOString() });
		} else if (text && noting.el) {
			const s = sourceOf(noting.el);
			const mark: Mark = {
				id: newId(),
				kind: 'note',
				note: text,
				element: describe(noting.el),
				at: s?.at ?? null,
				usedFrom: s?.usedFrom ?? [],
				quote: (noting.el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40),
				...(noting.tip != null ? { on: 'tooltip' as const, tip: noting.tip } : {}),
				...(noting.pick ? { pick: noting.pick } : {}),
				created: new Date().toISOString()
			};
			markup.marks.push(mark);
			live.pin(mark.id, noting.el);
			void noting.shot?.then(async (b) => {
				if (!b) return;
				await putShot(mark.id, b);
				const m = markup.marks.find((x) => x.id === mark.id);
				if (!m) return;
				m.shot = true;
				// Markup may have been turned off meanwhile.
				saveMarkup();
			});
		}
		if (noting.shotUrl) URL.revokeObjectURL(noting.shotUrl);
		noting = null;
		endOnce();
	}

	// ——— Tips tool ———

	const MAX_TIPS = 150;
	const CONTROL = 'button, a, [role="button"], [role="tab"], [role="radio"], [role="checkbox"], [role="switch"], [role="option"], input, select, textarea, label, [data-tip]';

	/** Whether some of `el` is on top where it sits, not hidden under another pane or clipped away. */
	function inView(el: Element, r: DOMRect): boolean {
		const points = [
			[r.left + r.width / 2, r.top + r.height / 2],
			[r.left + 3, r.top + 3],
			[r.right - 3, r.bottom - 3]
		];
		for (const [x, y] of points) {
			if (x < 0 || y < 0 || x > vw || y > vh) continue;
			const top = document.elementsFromPoint(x, y).find((n) => !isOwnUi(n));
			if (top && (el === top || el.contains(top))) return true;
		}
		return false;
	}

	/** Every part on screen with a tooltip, and where it is. */
	const tips = $derived.by(() => {
		void tickN;
		if (markup.tool !== 'tips') return [];
		void markup.marks.length;
		const out: { el: Element; text: string; box: Box }[] = [];
		const candidates = new Set<Element>([...shellTipped(), ...document.body.querySelectorAll('[data-tip], [title], button[aria-label], a[aria-label], [role="button"][aria-label]')]);
		for (const el of candidates) {
			if (out.length >= MAX_TIPS) break;
			if (isOwnUi(el)) continue;
			const tip = tipOf(el);
			if (!tip) continue;
			const r = el.getBoundingClientRect();
			if (r.width === 0 || r.height === 0 || r.bottom < 0 || r.right < 0 || r.top > vh || r.left > vw) continue;
			if (!el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) || !inView(el, r)) continue;
			out.push({ el, text: tip.text, box: boxOf(r) });
		}
		return out;
	});

	/** Tips sit above their part, centred, like the app's own; below it near the top of the window. */
	function tipStyle(box: Box, el: Element): string {
		const above = box.top > 34;
		const i = tipOrder.indexOf(el);
		const z = 2147482500 + (i < 0 ? 0 : i + 1);
		return `left: ${box.left + box.width / 2}px; top: ${above ? box.top - 4 : box.top + box.height + 4}px; transform: translate(-50%, ${above ? '-100%' : '0'}); z-index: ${z}`;
	}

	/** Where each tip goes so none overlap, with a line back to its part when it had to move. */
	const tipSpots = $derived.by(() => {
		const shown = tips.filter((t) => t.el !== tipEdit?.el);
		const spots = layoutTips(
			shown.map((t) => {
				const size = tipSizes.get(t.el) ?? { w: Math.min(320, t.text.length * 6.5 + 24), h: 26 };
				return { anchor: t.box, width: size.w, height: size.h };
			}),
			vw,
			vh,
			EDGE
		);
		return shown.map((t, i) => ({ ...t, ...spots[i] }));
	});

	/** Notes a tip's size once it's drawn, so the layout uses its real size. */
	function measureTip(el: Element) {
		return (node: HTMLElement) => {
			const w = node.offsetWidth;
			const h = node.offsetHeight;
			const was = tipSizes.get(el);
			if (!was || was.w !== w || was.h !== h) tipSizes.set(el, { w, h });
		};
	}

	/**
	 * Keeps a tip (or the tip editor) inside the window: nudged sideways, and flipped to the other
	 * side of its part when it would run off the top or bottom, or held at that edge when it can't flip.
	 */
	function onScreen(box: Box) {
		return (node: HTMLElement) => {
			fitOnScreen(node, box);
			// Typing grows it, so it's fitted again whenever its size changes (margins don't change it).
			const ro = new ResizeObserver(() => fitOnScreen(node, box));
			ro.observe(node);
			return () => ro.disconnect();
		};
	}

	function fitOnScreen(node: HTMLElement, box: Box) {
		node.style.marginLeft = node.style.marginTop = '0px';
		const r = node.getBoundingClientRect();
		const shift = Math.max(0, EDGE - r.left) + Math.min(0, vw - EDGE - r.right);
		if (shift) node.style.marginLeft = `${shift}px`;
		const below = box.top + box.height + 4;
		const above = box.top - 4 - r.height;
		let top = r.top;
		// Flipped only when it fits there; a part taller than the window keeps it at the near edge.
		if (top < EDGE) top = below + r.height <= vh - EDGE ? below : EDGE;
		else if (r.bottom > vh - EDGE) top = above >= EDGE ? above : vh - EDGE - r.height;
		if (top !== r.top) node.style.marginTop = `${top - r.top}px`;
	}

	function toFront(el: Element) {
		tipOrder = [...tipOrder.filter((x) => x !== el && x.isConnected), el];
	}

	function tipField(el: Element, attr: string): Field {
		return { kind: 'tooltip', node: el, attr, value: readField({ node: el, attr }), source: sourceOf(el), element: describe(el) };
	}

	/** Opens a tip to type in: the part's own, or a new one when it has none. */
	async function startTip(el: Element) {
		closeAll();
		toFront(el);
		const tip = tipOf(el);
		const added = markup.marks.find((m) => m.kind === 'edit' && !m.from && live.anchor(m.id) === el);
		if (tip && !added) {
			const field = tipField(el, tip.attr);
			tipEdit = { el, attr: tip.attr, from: markFor(field, tip.text)?.from ?? tip.text, value: tip.text, start: tip.text, markId: null };
		} else {
			tipEdit = { el, attr: 'data-tip', from: '', value: tip?.text ?? '', start: tip?.text ?? '', markId: added?.id ?? null };
		}
		hover = null;
		await tick();
		const area = document.querySelector<HTMLTextAreaElement>('[data-markup-tip]');
		area?.focus();
		area?.select();
	}

	function typeTip(value: string) {
		if (!tipEdit) return;
		tipEdit.value = value;
		const { el, attr, from } = tipEdit;
		if (from) return setField(tipField(el, attr), from, value.trim() ? value : from);
		// A new tip: the mark follows the words, and goes when they're cleared.
		const text = value.trim();
		const i = markup.marks.findIndex((m) => m.id === tipEdit!.markId);
		if (!text) {
			setAttr(el, attr, null);
			if (i >= 0) markup.marks.splice(i, 1);
			tipEdit.markId = null;
			return;
		}
		setAttr(el, attr, value);
		if (i >= 0) return void (markup.marks[i].to = value);
		const s = sourceOf(el);
		const mark: Mark = {
			id: newId(),
			kind: 'edit',
			field: 'tooltip',
			attr,
			from: '',
			to: value,
			element: describe(el),
			at: s?.at ?? null,
			usedFrom: s?.usedFrom ?? [],
			quote: quoteOf(el),
			created: new Date().toISOString()
		};
		markup.marks.push(mark);
		live.pin(mark.id, el);
		tipEdit.markId = mark.id;
	}

	function endTip(keep: boolean) {
		if (!tipEdit) return;
		if (!keep) typeTip(tipEdit.start);
		tipEdit = null;
	}

	function noteTip() {
		if (!tipEdit) return;
		const { el, value } = tipEdit;
		endTip(true);
		void startNote(el, null, '', tipOf(el)?.text ?? value);
	}

	/** The control under the pointer, for a new tip; else the part with words. */
	function controlAt(x: number, y: number): Element | null {
		const under = document.elementFromPoint(x, y);
		if (!under || isOwnUi(under)) return null;
		return under.closest(CONTROL) ?? partAt(x, y);
	}

	// ——— Picking ———

	function pick(x: number, y: number): void {
		if (markup.tool === 'text') {
			const t = textAt(x, y);
			if (t) return void startEdit(t);
			// No words here: show what the part carries instead (an icon's tooltip, say).
			const el = partAt(x, y);
			if (el) inspect(el);
			return;
		}
		if (markup.tool === 'tips') {
			const ctl = controlAt(x, y);
			if (ctl) void startTip(ctl);
			return;
		}
		const el = partAt(x, y);
		if (!el) return;
		if (markup.tool === 'inspect') inspect(el);
		else if (markup.tool === 'style') startStyle(el);
		else if (markup.tool === 'note') void startNote(elementAt(x, y) ?? el, null);
	}

	function closeAll() {
		hideLine();
		endEdit(true);
		endTip(true);
		inspecting = null;
		styling = null;
		if (noting) saveNote();
	}

	function setTool(tool: Tool | null) {
		closeAll();
		markup.tool = markup.tool === tool ? null : tool;
		markup.listOpen = false;
		markup.settingsOpen = false;
		hover = null;
		saveMarkup();
	}

	/** Some windows refuse the clipboard API; the old copy command still works from a click. */
	async function copyText(text: string): Promise<boolean> {
		try {
			await navigator.clipboard.writeText(text);
			return true;
		} catch {
			const area = document.createElement('textarea');
			area.value = text;
			area.style.cssText = 'position: fixed; opacity: 0; pointer-events: none';
			toolbar?.append(area);
			area.select();
			const ok = document.execCommand('copy');
			area.remove();
			return ok;
		}
	}

	async function copyPrompt() {
		closeAll();
		if (!markup.marks.length) return say('Nothing marked yet');
		const n = markup.marks.length;
		if (await copyText(report(markup.marks))) say(`Copied ${n} mark${n === 1 ? '' : 's'}`);
		else say('Couldn’t reach the clipboard');
	}

	/** What Send will do, in words, from its switches ("Add as tasks and send to agent"). */
	function sendWhat(): string {
		const on = (markupConfig.send?.options ?? []).filter((o) => o.type === 'switch' && sendSettings()[o.id] === true).map((o) => o.label);
		if (!on.length) return 'Nothing is turned on in Send’s settings';
		return on.map((l, i) => (i ? l.charAt(0).toLowerCase() + l.slice(1) : l)).join(' and ');
	}

	async function send() {
		closeAll();
		if (!markup.marks.length) return say('Nothing marked yet');
		const r = await sendMarks();
		if (r.sent && !r.failed) say(`Sent ${r.sent} mark${r.sent === 1 ? '' : 's'}`);
		else if (r.sent) say(`Sent ${r.sent}; ${r.failed} didn’t go${r.error ? `: ${r.error}` : ''}`);
		else say(r.error ? `Couldn’t send: ${r.error}` : 'Nothing was sent');
	}

	/** The source line a picked part came from, for its Copy button. */
	async function copySource(at: string | null | undefined) {
		if (!at) return;
		if (await copyText(at)) say('Source location copied');
	}

	let confirmClear = $state(false);
	function clearMarks() {
		if (!confirmClear) {
			confirmClear = true;
			setTimeout(() => (confirmClear = false), 2500);
			return;
		}
		closeAll();
		for (const m of markup.marks) void dropShot(m.id);
		markup.marks = [];
		confirmClear = false;
		markup.listOpen = false;
	}

	// ——— Toolbar position ———

	const TB_FALLBACK = { w: 420, h: 44 };
	// The toolbar's size, tracked: when Copy Prompt's label shows or hides it fits the window again.
	let tbW = $state(0);
	let tbH = $state(0);
	const tbPos = $derived.by(() => {
		const w = tbW || TB_FALLBACK.w;
		const h = tbH || TB_FALLBACK.h;
		const p = markup.pos ?? { x: (vw - w) / 2, y: vh - h - 16 };
		return { x: Math.min(Math.max(EDGE, p.x), vw - w - EDGE), y: Math.min(Math.max(EDGE, p.y), vh - h - EDGE) };
	});
	const listBelow = $derived(tbPos.y < vh / 2);

	function grab(event: PointerEvent) {
		if (event.button !== 0) return;
		const handle = event.currentTarget as HTMLElement;
		const start = { x: event.clientX, y: event.clientY };
		const from = { ...tbPos };
		handle.setPointerCapture(event.pointerId);
		dragging = true;
		const move = (e: PointerEvent) => (markup.pos = { x: from.x + e.clientX - start.x, y: from.y + e.clientY - start.y });
		const up = () => {
			handle.removeEventListener('pointermove', move);
			handle.removeEventListener('pointerup', up);
			handle.removeEventListener('pointercancel', up);
			dragging = false;
			markup.pos = { ...tbPos };
			saveMarkup();
		};
		handle.addEventListener('pointermove', move);
		handle.addEventListener('pointerup', up);
		handle.addEventListener('pointercancel', up);
	}

	/** The toolbar moves with the arrow keys too (Shift for bigger steps). */
	function nudge(e: KeyboardEvent) {
		const d: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
		const m = d[e.key];
		if (!m) return;
		e.preventDefault();
		const by = e.shiftKey ? 50 : 10;
		markup.pos = { x: tbPos.x + m[0] * by, y: tbPos.y + m[1] * by };
		saveMarkup();
	}

	// ——— Panels ———

	/**
	 * Where a panel of this size sits: beside `box` and clear of it, on the first side with room
	 * (right, left, below, above), inside the window and clear of the toolbar. With room on no side
	 * it takes the roomiest.
	 */
	function place(box: Box, w: number, h: number, cap = Infinity) {
		const GAP = 20;
		// The toolbar takes a strip off the top or bottom of the window, whichever it's nearer.
		let top0 = EDGE;
		let bottom0 = vh - EDGE;
		const tb = toolbar?.getBoundingClientRect();
		if (tb && tb.height) {
			if (tb.top + tb.height / 2 > vh / 2) bottom0 = Math.min(bottom0, tb.top - EDGE);
			else top0 = Math.max(top0, tb.bottom + EDGE);
		}
		const maxH = Math.min(bottom0 - top0, cap);
		h = Math.min(h, maxH);
		const right = box.left + box.width + GAP;
		const bottom = box.top + box.height + GAP;
		const room = { right: vw - EDGE - right, left: box.left - GAP - EDGE, below: bottom0 - bottom, above: box.top - GAP - top0 };
		const need = { right: w, left: w, below: h, above: h };
		const sides = ['right', 'left', 'below', 'above'] as const;
		const side = sides.find((s) => room[s] >= need[s]) ?? sides.reduce((a, b) => (room[b] / need[b] > room[a] / need[a] ? b : a));
		const x = (v: number) => Math.min(Math.max(EDGE, v), vw - w - EDGE);
		const y = (v: number) => Math.min(Math.max(top0, v), bottom0 - h);
		const at = { right: [right, box.top], left: [box.left - GAP - w, box.top], below: [box.left, bottom], above: [box.left, box.top - GAP - h] }[side];
		return `left: ${x(at[0])}px; top: ${y(at[1])}px; width: ${w}px; max-height: ${maxH}px`;
	}

	const pins = $derived.by(() => {
		void tickN;
		return markup.marks.map((m, i) => {
			const el = live.anchor(m.id);
			const r = el?.getBoundingClientRect();
			return { m, n: i + 1, at: r && r.width + r.height > 0 ? { x: r.left, y: r.top } : null };
		});
	});

	function openMark(m: Mark) {
		const el = live.anchor(m.id);
		markup.listOpen = false;
		if (m.kind === 'note') void startNote(el, m.id, m.note ?? '');
		else if (el) {
			el.scrollIntoView({ block: 'center' });
			if (m.kind === 'style') startStyle(el);
			else inspect(el);
		}
	}

	const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t.matches('input, textarea, select'));

	onMount(() => {
		const opts = { capture: true } as const;
		const swallow = (e: Event) => {
			if (!markup.tool || passing || isOwnUi(e.target as Node)) return;
			e.preventDefault();
			e.stopImmediatePropagation();
		};
		const down = (e: PointerEvent) => {
			if (!markup.tool || passing || isOwnUi(e.target as Node)) return;
			swallow(e);
			if (e.button !== 0) return;
			// Finish what's open first; the next click picks.
			if (editing || inspecting || noting || tipEdit || styling) return closeAll();
			pick(e.clientX, e.clientY);
		};
		const move = (e: PointerEvent): void => {
			showLine(e.clientX, e.clientY, e.target);
			if (dragging) return;
			if (isOwnUi(e.target as Node)) {
				hover = null;
				return;
			}
			hoverAt(e.clientX, e.clientY);
		};
		// An open dialog pulls focus back into itself; markup's own fields keep it.
		const focus = (e: FocusEvent) => {
			if (isOwnUi(e.target as Node) || (e.type === 'focusout' && isOwnUi(e.relatedTarget as Node))) e.stopImmediatePropagation();
		};
		const key = (e: KeyboardEvent) => {
			passing = e.altKey;
			if (passing) hover = null;
			if (e.type !== 'keydown') return;
			// Hidden while typing; the next move shows it again.
			hideLine();
			if (e.key === 'Escape') {
				if (editing) endEdit(false);
				else if (tipEdit) endTip(false);
				else if (noting) leaveNote();
				else if (inspecting) inspecting = null;
				else if (styling) styling = null;
				else if (markup.listOpen || markup.settingsOpen) markup.listOpen = markup.settingsOpen = false;
				else if (markup.tool) setTool(null);
				else return;
				e.preventDefault();
				e.stopImmediatePropagation();
				return;
			}
			// A new note moves out to the part around it (⌥↑) and back in (⌥↓), even while typing.
			if (noting?.el && !noting.id && e.type === 'keydown' && e.altKey && !e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
				e.preventDefault();
				e.stopImmediatePropagation();
				walkNote(e.key === 'ArrowUp');
				return;
			}
			// Duplicate (⌘D), even while typing: the part being looked at, styled or typed in.
			if (matchesShortcut(DUPLICATE_KEYS, e)) {
				const target = duplicateTarget();
				if (target) {
					e.preventDefault();
					e.stopImmediatePropagation();
					duplicate(target);
					return;
				}
			}
			if (inspecting && e.key === 'ArrowUp' && !isTyping(e.target) && inspecting.el.parentElement && inspecting.el.parentElement !== document.body) {
				e.preventDefault();
				inspect(inspecting.el.parentElement);
				return;
			}
			if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
			const tool = TOOLS.find((t) => t.key.toLowerCase() === e.key.toLowerCase());
			if (tool) {
				e.preventDefault();
				e.stopImmediatePropagation();
				setTool(tool.id);
			}
		};
		const bump = () => {
			tickN++;
			vw = innerWidth;
			vh = innerHeight;
			if (editing?.field.node.isConnected) editing.box = wordsBox(editing.field.node as Text);
		};
		const blur = () => (passing = false);
		addEventListener('pointerdown', down, opts);
		for (const t of ['mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'contextmenu'] as const) addEventListener(t, swallow, opts);
		addEventListener('pointermove', move, { capture: true, passive: true });
		addEventListener('focusin', focus, opts);
		addEventListener('focusout', focus, opts);
		addEventListener('keydown', key, opts);
		addEventListener('keyup', key, opts);
		addEventListener('blur', blur);
		// The page moving takes the Style panel along; the part growing as it's styled, a list in the
		// panel scrolling, or a panel dragged somewhere doesn't.
		const moved = (e: Event) => {
			bump();
			hideLine();
			if (e.target instanceof Element && isOwnUi(e.target)) return;
			if (styling && !styleAt) styleAnchor = boxOf(styling.el.getBoundingClientRect());
		};
		addEventListener('scroll', moved, { capture: true, passive: true });
		addEventListener('resize', moved);
		const timer = setInterval(bump, 400);
		const unfollow = followMarkup();
		if (waiting().length) followAgent();
		// The page is going (a reload, the tab closed): what's open is kept, as when it's turned off.
		const leave = () => {
			closeAll();
			saveMarkup();
		};
		addEventListener('pagehide', leave);
		return () => {
			leave();
			removeEventListener('pagehide', leave);
			unfollow();
			removeEventListener('pointerdown', down, opts);
			for (const t of ['mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'contextmenu'] as const) removeEventListener(t, swallow, opts);
			removeEventListener('pointermove', move, { capture: true });
			removeEventListener('focusin', focus, opts);
			removeEventListener('focusout', focus, opts);
			removeEventListener('keydown', key, opts);
			removeEventListener('keyup', key, opts);
			removeEventListener('blur', blur);
			removeEventListener('scroll', moved, { capture: true });
			removeEventListener('resize', moved);
			clearInterval(timer);
			clearTimeout(flashTimer);
			live.stop();
		};
	});

	const count = $derived(markup.marks.length);
	// The inspected part's source line and the components it sits in (from the source tags when the dev server adds them).
	const inspectPick = $derived(inspecting ? pickOf(inspecting.el) : null);
	const inspectAt = $derived(inspectPick?.source ?? inspecting?.source?.at ?? null);
	const inspectChain = $derived(inspectPick?.chain ?? []);
	const canSend = !!markupConfig.send;
	const sentList = $derived([...markup.sent].reverse());
	const cursor = $derived(markup.tool && !passing ? (markup.tool === 'text' ? 'text' : 'crosshair') : '');
	$effect(() => {
		document.documentElement.style.cursor = cursor;
		return () => (document.documentElement.style.cursor = '');
	});
	// The app's own tooltip would sit on top of the ones shown here.
	$effect(() => {
		document.documentElement.toggleAttribute('data-markup-tips', markup.tool === 'tips' || !!tipEdit);
		return () => document.documentElement.removeAttribute('data-markup-tips');
	});
</script>

<ShellTooltipHost root={host} />

{#snippet sentRow(m: SentMark)}
	<div class="flex items-start gap-2 rounded-md px-2 py-1.5" data-testid="markup-sent-{m.id}">
		<ParasolIcon name="lucide:check" class="text-muted-foreground mt-0.5 size-4 shrink-0" />
		<span class="min-w-0 flex-1">
			<span class="text-body block break-words">{summary(m)}</span>
			<span class="text-muted-foreground text-caption flex min-w-0 items-center gap-1.5">
				{#if m.task}
					<!-- link-ok: the address of the task the app's own Send just made (an in-app path) -->
					{#if m.task.href}<a class="parasol-focus truncate underline" href={m.task.href} data-testid="markup-sent-task">{m.task.label}</a>{:else}<span class="truncate">{m.task.label}</span>{/if}
				{/if}
				{#if m.agent}<span class="parasol-markup-state shrink-0 rounded px-1" data-state={m.state} data-testid="markup-sent-state">{STATE_LABEL[m.state ?? 'queued']}</span>{/if}
			</span>
			{#if m.message}<span class="text-muted-foreground text-caption block break-words">{m.message}</span>{/if}
		</span>
	</div>
{/snippet}

<!-- The Text tool's insert line (drawn by the kit's insertLine) -->
<div {@attach lineHost}></div>

<!-- What the pointer is over -->
{#if hover && !editing}
	<div class="parasol-markup-hover pointer-events-none fixed z-[2147483000] rounded-sm" style="left: {hover.box.left - 2}px; top: {hover.box.top - 2}px; width: {hover.box.width + 4}px; height: {hover.box.height + 4}px"></div>
	<div
		class="bg-foreground text-background text-caption pointer-events-none fixed z-[2147483001] max-w-[min(420px,90vw)] truncate rounded px-1.5 font-mono"
		style="left: {Math.max(4, hover.box.left)}px; top: {hover.box.top > 22 ? hover.box.top - 20 : hover.box.top + hover.box.height + 4}px"
	>
		{hover.label}
	</div>
{/if}

<!-- Tips tool: every tooltip on screen; click one to bring it to the front and change it -->
{#if tipHover}
	{@const r = tipHover.getBoundingClientRect()}
	<div class="parasol-markup-hover pointer-events-none fixed z-[2147482400] rounded-sm" style="left: {r.left - 2}px; top: {r.top - 2}px; width: {r.width + 4}px; height: {r.height + 4}px"></div>
{/if}
{#if tipSpots.some((t) => t.line)}
	<svg class="pointer-events-none fixed inset-0 z-[2147482450]" width={vw} height={vh} aria-hidden="true">
		{#each tipSpots as t (t.el)}
			{#if t.line}
				<line class="parasol-markup-line" class:on={tipHover === t.el || tipOrder.at(-1) === t.el} class:dim={!!tipHover && tipHover !== t.el} x1={t.line.x1} y1={t.line.y1} x2={t.line.x2} y2={t.line.y2} />
				<circle class="parasol-markup-line" class:on={tipHover === t.el || tipOrder.at(-1) === t.el} class:dim={!!tipHover && tipHover !== t.el} cx={t.line.x2} cy={t.line.y2} r="2" />
			{/if}
		{/each}
	</svg>
{/if}
{#each tipSpots as t (t.el)}
	{@const i = tipOrder.indexOf(t.el)}
	<!-- button-ok: a tooltip drawn over the page that opens its editor, in the tooltip's own look -->
	<button
		type="button"
		class="parasol-markup-bubble text-label pointer-events-auto fixed w-max max-w-xs rounded-md px-2.5 py-1 text-left whitespace-pre-line shadow-md"
		class:front={tipOrder.at(-1) === t.el}
		class:dim={!!tipHover && tipHover !== t.el}
		style="left: {t.left}px; top: {t.top}px; z-index: {2147482500 + (i < 0 ? 0 : i + 1)}"
		{@attach measureTip(t.el)}
		aria-label="Change the tooltip “{t.text}”"
		onpointerenter={() => (tipHover = t.el)}
		onpointerleave={() => tipHover === t.el && (tipHover = null)}
		onclick={() => void startTip(t.el)}
		data-testid="markup-tip">{t.text}</button
	>
{/each}

<!-- The tip being written -->
{#if tipEdit}
	{@const box = (void tickN, boxOf(tipEdit.el.getBoundingClientRect()))}
	<div class="parasol-markup-hover selected pointer-events-none fixed z-[2147483000] rounded-sm" style="left: {box.left - 2}px; top: {box.top - 2}px; width: {box.width + 4}px; height: {box.height + 4}px"></div>
	<div
		class="parasol-markup-bubble front parasol-focus-within text-label pointer-events-auto fixed flex w-max max-w-xs flex-col gap-1 rounded-md p-1.5 shadow-lg"
		style="{tipStyle(box, tipEdit.el)}; z-index: 2147483004"
		{@attach onScreen(box)}
		role="dialog"
		aria-label="Tooltip"
		data-testid="markup-tip-editor"
	>
		<textarea
			data-markup-tip
			class="parasol-markup-tip-field text-label min-w-40 resize-none rounded px-1.5 py-1"
			rows="1"
			aria-label="Tooltip text"
			placeholder="New tooltip"
			value={tipEdit.value}
			oninput={(e) => typeTip(e.currentTarget.value)}
			onkeydown={(e) => {
				if (e.key === 'Enter' && !e.shiftKey) {
					e.preventDefault();
					endTip(true);
				}
			}}
		></textarea>
		<div class="flex items-center gap-1 px-0.5">
			<span class="parasol-markup-tip-muted text-caption min-w-0 flex-1 truncate font-mono">
				{#if tipEdit.from && tipEdit.from !== tipEdit.value}Was “{tipEdit.from}”{:else}{sourceLabel(sourceOf(tipEdit.el))}{/if}
			</span>
			<!-- button-ok: a small button inside the inverted tooltip bubble, in the bubble's colours -->
			<button type="button" class="parasol-markup-tip-btn" {@attach shellTooltip('Add a Note to This Tooltip')} aria-label="Add a note to this tooltip" onclick={noteTip}><ParasolIcon name="lucide:sticky-note" /></button>
		</div>
	</div>
{/if}

<!-- Numbered pins on every mark that's on the page -->
{#each pins as p (p.m.id)}
	{#if p.at}
		<!-- button-ok: a numbered pin on the page, a dot in the mark's colour -->
		<button
			type="button"
			class="parasol-markup-pin text-caption fixed z-[2147483002] flex size-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full font-semibold tabular-nums shadow-md"
			class:note={p.m.kind === 'note'}
			class:scrubbing
			style="left: {Math.max(10, p.at.x)}px; top: {Math.max(10, p.at.y)}px"
			{@attach shellTooltip(p.m.kind === 'note' ? p.m.note : summary(p.m))}
			aria-label="Mark {p.n}: {markKind(p.m)}"
			onclick={() => openMark(p.m)}>{p.n}</button
		>
	{/if}
{/each}

<!-- Text tool: type over the words in place -->
{#if editing}
	<textarea
		bind:this={editor}
		class="parasol-markup-inline fixed z-[2147483003] resize-none overflow-x-hidden overflow-y-auto rounded-sm p-0"
		style="{editing.style}; left: {editing.box.left - 3}px; top: {editing.box.top - 2}px; min-width: {Math.max(24, editing.box.width + 6)}px; max-width: {vw - editing.box.left - EDGE}px; min-height: {editing.box.height + 4}px; max-height: {Math.max(editing.box.height + 4, vh - editing.box.top - EDGE)}px; padding: 2px 3px"
		rows="1"
		spellcheck="true"
		aria-label="Text"
		value={editing.value}
		oninput={(e) => typeEdit(e.currentTarget.value)}
		onkeydown={(e) => {
			if (e.key === 'Enter' && !e.shiftKey) {
				e.preventDefault();
				endEdit(true);
			}
		}}
		onblur={() => endEdit(true)}
		data-testid="markup-editor"
	></textarea>
	{#if editing.from !== editing.value || editing.fresh}
		<div
			class="bg-popover text-muted-foreground text-caption pointer-events-none fixed z-[2147483003] max-w-[min(420px,90vw)] truncate rounded border border-border px-1.5 py-0.5 shadow-sm"
			style="left: {editing.box.left}px; top: {editing.box.top + editing.box.height + 6}px"
		>
			{editing.fresh ? 'New copy' : `Was “${editing.from}”`} · Enter keeps, Esc {editing.fresh ? 'removes it' : 'undoes'}
		</div>
	{/if}
{/if}

<!-- Inspect tool: every word the part carries -->
{#if inspecting}
	{@const box = boxOf(inspecting.el.getBoundingClientRect())}
	<div class="parasol-markup-hover selected pointer-events-none fixed z-[2147483000] rounded-sm" style="left: {box.left - 2}px; top: {box.top - 2}px; width: {box.width + 4}px; height: {box.height + 4}px"></div>
	<div
		class="parasol-markup-panel bg-popover text-popover-foreground pointer-events-auto fixed z-[2147483004] flex max-h-[min(70vh,560px)] flex-col overflow-hidden rounded-xl border border-parasol-menu-border"
		style={place(box, Math.min(PANEL_W, vw - 2 * EDGE), inspectPanelH || 360)}
		bind:offsetHeight={inspectPanelH}
		role="dialog"
		aria-label="Inspect"
		data-testid="markup-inspect"
	>
		<div class="flex items-start gap-1 border-b border-border px-3 py-2">
			<div class="min-w-0 flex-1">
				<div class="text-body truncate font-medium">{describe(inspecting.el)}</div>
				<Button
					variant="link"
					size="xs"
					class="text-muted-foreground h-auto max-w-full justify-start truncate px-0 font-mono font-normal"
					{@attach shellTooltip('Copy Source Location')}
					onclick={() => copySource(inspectAt)}
					data-testid="markup-inspect-source"
				>
					{inspectAt ?? 'No source: built by a library'}
				</Button>
				{#if inspectChain.length > 1}
					<div class="text-caption text-muted-foreground truncate" {@attach shellTooltip(inspectChain.join('\n'))}>in {chainLabel(inspectChain.slice(0, -1))}</div>
				{/if}
			</div>
			<Button variant="ghost" size="icon-sm" {@attach shellTooltip({ text: 'Parent', keys: '↑' })} aria-label="Inspect its parent" onclick={() => inspecting?.el.parentElement && inspect(inspecting.el.parentElement)}><ParasolIcon name="lucide:arrow-up" /></Button>
			<Button variant="ghost" size="icon-sm" {@attach shellTooltip({ text: 'Duplicate', keys: DUPLICATE_KEYS })} aria-label="Duplicate" onclick={() => inspecting && duplicate(inspecting.el)} data-testid="markup-duplicate"><ParasolIcon name="lucide:copy-plus" /></Button>
			<Button variant="ghost" size="icon-sm" {@attach shellTooltip('Add Note')} aria-label="Add a note" onclick={() => inspecting && void startNote(inspecting.el, null)}><ParasolIcon name="lucide:sticky-note" /></Button>
			<Button variant="ghost" size="icon-sm" {@attach shellTooltip({ text: 'Close', keys: 'Esc' })} aria-label="Close" onclick={() => (inspecting = null)}><ParasolIcon name="lucide:x" /></Button>
		</div>
		<div class="flex-1 space-y-3 overflow-y-auto px-3 py-3">
			{#each inspecting.fields as f, i (i)}
				{@const was = originalOf(f, readField(f))}
				<label class="block space-y-1">
					<span class="text-label flex items-center gap-1.5 font-medium">
						{KIND_LABEL[f.kind]}
						{#if f.attr}<code class="bg-muted text-muted-foreground text-caption rounded px-1">{f.attr}</code>{/if}
						{#if f.source && f.source.at !== inspecting.source?.at}<span class="text-muted-foreground text-caption ml-auto truncate font-mono font-normal">{f.source.at.replace(/:\d+$/, '')}</span>{/if}
					</span>
					<textarea class="parasol-markup-field parasol-focus bg-background text-body w-full resize-none rounded-md border border-input px-2 py-1.5" rows="1" value={inspecting.values[i]} oninput={(e) => typeField(i, e.currentTarget.value)}></textarea>
					{#if was != null}<span class="text-muted-foreground text-caption block truncate">Was “{was}”</span>{/if}
				</label>
			{:else}
				<p class="text-muted-foreground text-body">No words here. Try its parent (↑).</p>
			{/each}
			{#if !tipOf(inspecting.el)}
				<Button variant="outline" size="sm" onclick={() => inspecting && void startTip(inspecting.el)} data-testid="markup-add-tip">Add Tooltip</Button>
			{/if}
		</div>
	</div>
{/if}

<!-- Style tool: restyle a part as you watch -->
{#if styling}
	{@const box = (void tickN, boxOf(styling.el.getBoundingClientRect()))}
	{@const width = Math.min(PANEL_W, vw - 2 * EDGE)}
	<div class="parasol-markup-hover selected pointer-events-none fixed z-[2147483000] rounded-sm" class:scrubbing style="left: {box.left - 2}px; top: {box.top - 2}px; width: {box.width + 4}px; height: {box.height + 4}px"></div>
	<StylePanel
		{host}
		{styling}
		changed={!!styleMarkOf(styling.el, styling.source)}
		style={styleAt ? `left: ${styleAt.x}px; top: ${styleAt.y}px; width: ${width}px; max-height: ${Math.min(vh - styleAt.y - EDGE, STYLE_MAX_H)}px` : place(styleAnchor ?? box, width, stylePanelH || 480, STYLE_MAX_H)}
		bind:height={stylePanelH}
		{setStyle}
		resetAll={resetStyle}
		onparent={() => styling?.el.parentElement && styling.el.parentElement !== document.body && startStyle(styling.el.parentElement)}
		onduplicate={() => styling && duplicate(styling.el)}
		onclose={() => (styling = null)}
		onhandledown={dragStyle}
	/>
{/if}

<!-- Note tool -->
{#if noting}
	{#if noting.el && !noting.id}
		<div class="parasol-markup-hover selected pointer-events-none fixed z-[2147483000] rounded-sm" style="left: {noting.box.left - 2}px; top: {noting.box.top - 2}px; width: {noting.box.width + 4}px; height: {noting.box.height + 4}px"></div>
	{/if}
	<div
		class="parasol-markup-panel bg-popover text-popover-foreground pointer-events-auto fixed z-[2147483004] flex flex-col rounded-xl border border-parasol-menu-border p-2"
		style={place(noting.box, Math.min(320, vw - 2 * EDGE), notePanelH || (noting.pick ? 260 : 140))}
		bind:offsetHeight={notePanelH}
		role="dialog"
		aria-label="Note"
		data-testid="markup-note"
	>
		{#if noting.tip != null}
			<div class="text-muted-foreground text-label mb-1 shrink-0 truncate px-1">On the tooltip “{noting.tip}”</div>
		{:else if noting.el}<div class="text-muted-foreground text-label mb-1 shrink-0 truncate px-1">{describe(noting.el)}</div>{/if}
		{#if noting.pick}
			{@const p = noting.pick}
			<div class="mb-1.5 flex shrink-0 items-center gap-1 px-1" data-testid="markup-note-pick">
				<div class="min-w-0 flex-1">
					<div class="text-caption truncate font-mono" {@attach shellTooltip(p.source ?? 'No source line')} data-testid="markup-note-source">{p.source ?? 'No source line (built by a library)'}</div>
					{#if p.chain.length > 1}<div class="text-muted-foreground text-caption truncate" {@attach shellTooltip(p.chain.join('\n'))}>in {chainLabel(p.chain.slice(0, -1))}</div>{/if}
				</div>
				<Button variant="ghost" size="icon-sm" disabled={!p.source} {@attach shellTooltip('Copy Source Location')} aria-label="Copy source location" onclick={() => copySource(p.source)} data-testid="markup-copy-source"><ParasolIcon name="lucide:copy" /></Button>
				<Button variant="ghost" size="icon-sm" {@attach shellTooltip({ text: 'Pick the Part Around It', keys: ['⌥', '↑'] })} aria-label="Pick the part around it" onclick={() => walkNote(true)}><ParasolIcon name="lucide:arrow-up" /></Button>
				<Button variant="ghost" size="icon-sm" disabled={!noting.inner?.length} {@attach shellTooltip({ text: 'Back to the Part Inside', keys: ['⌥', '↓'] })} aria-label="Back to the part inside" onclick={() => walkNote(false)}><ParasolIcon name="lucide:arrow-down" /></Button>
			</div>
			{#if noting.shotUrl}<img class="parasol-markup-shot mb-1.5 w-full shrink-0 rounded-md border border-border" src={noting.shotUrl} alt="Screenshot around {describe(noting.el ?? document.body)}" data-testid="markup-note-shot" />{/if}
		{/if}
		<textarea
			data-markup-note
			class="parasol-markup-field parasol-focus bg-background text-body w-full resize-none rounded-md border border-input px-2 py-1.5"
			rows="3"
			aria-label="Note"
			placeholder={noting.tip != null ? 'What should this tooltip say or do?' : 'What should change here?'}
			bind:value={noting.text}
			onkeydown={(e) => {
				if (e.key === 'Enter' && !e.shiftKey) {
					e.preventDefault();
					saveNote();
				}
			}}
		></textarea>
		<div class="mt-1 flex shrink-0 items-center justify-end gap-1">
			{#if noting.id}<Button variant="ghost" size="sm" class="text-destructive-text" onclick={() => noting?.id && removeMark(noting.id)}>Delete</Button>{/if}
			<Button variant="ghost" size="sm" onclick={cancelNote}>Cancel</Button>
			<Button size="sm" onclick={saveNote} data-testid="markup-note-save">Save</Button>
		</div>
	</div>
{/if}

<!-- The toolbar -->
<div
	bind:this={toolbar}
	bind:offsetWidth={tbW}
	bind:offsetHeight={tbH}
	class="parasol-markup-panel bg-popover text-popover-foreground pointer-events-auto fixed z-[2147483005] flex items-center gap-1 rounded-xl border border-parasol-menu-border p-1 whitespace-nowrap"
	style="left: {tbPos.x}px; top: {tbPos.y}px"
	role="toolbar"
	aria-label="Markup"
	data-testid="markup-toolbar"
>
	{#if markup.listOpen}
		<div
			class="parasol-markup-panel bg-popover absolute right-0 left-0 flex max-h-[50vh] flex-col overflow-hidden rounded-xl border border-parasol-menu-border"
			style={listBelow ? 'top: calc(100% + 6px)' : 'bottom: calc(100% + 6px)'}
			data-testid="markup-list"
		>
			<div class="flex-1 overflow-y-auto p-1">
				{#if canSend}<div class="text-muted-foreground text-label px-2 pt-1 pb-0.5 font-medium">Queue</div>{/if}
				{#each markup.marks as m, i (m.id)}
					<div class="parasol-markup-mark flex items-start gap-1 rounded-md">
						<!-- button-ok: a mark in the list, a row with two lines that opens the mark -->
						<button type="button" class="parasol-focus flex min-w-0 flex-1 items-start gap-2 rounded-md px-2 py-1.5 text-left" onclick={() => openMark(m)}>
							<span class="parasol-markup-pin text-caption mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full font-semibold" class:note={m.kind === 'note'}>{i + 1}</span>
							<span class="min-w-0 flex-1">
								<span class="text-body block break-words">{summary(m)}</span>
								<span class="text-muted-foreground text-caption block truncate">{markKind(m)} · {m.element}{(m.pick?.source ?? m.at) ? ` · ${m.pick?.source ?? m.at?.replace(/:\d+$/, '')}` : ''}</span>
							</span>
						</button>
						<Button variant="ghost" size="icon-sm" class="mt-0.5" {@attach shellTooltip('Remove')} aria-label="Remove mark {i + 1}" onclick={() => removeMark(m.id)}><ParasolIcon name="lucide:x" /></Button>
					</div>
				{:else}
					<p class="text-muted-foreground text-body px-2 py-3">No marks yet. Pick a tool and click the app.</p>
				{/each}
				{#if canSend && sentList.length}
					<div class="text-muted-foreground text-label mt-1 flex items-center border-t border-border px-2 pt-2 pb-0.5 font-medium">
						<span class="flex-1">Sent</span>
						<Button variant="ghost" size="xs" class="text-muted-foreground" onclick={clearSent} data-testid="markup-clear-sent">Clear</Button>
					</div>
					{#each sentList as m (m.id)}
						{@render sentRow(m)}
					{/each}
				{/if}
			</div>
			{#if count}
				<div class="flex justify-end border-t border-border p-1">
					<Button variant="ghost" size="sm" class="text-destructive-text" onclick={clearMarks}>{confirmClear ? 'Click Again to Clear All' : 'Clear All'}</Button>
				</div>
			{/if}
		</div>
	{/if}
	{#if markup.settingsOpen && canSend}
		<div
			class="parasol-markup-panel bg-popover absolute right-0 w-[min(320px,calc(100vw-16px))] rounded-xl border border-parasol-menu-border p-3"
			style={listBelow ? 'top: calc(100% + 6px)' : 'bottom: calc(100% + 6px)'}
			role="dialog"
			aria-label="Send settings"
			data-testid="markup-send-panel"
		>
			<div class="text-label mb-2 font-medium">When you send</div>
			<SendSettings inline />
		</div>
	{/if}

	<!-- button-ok: the toolbar's drag handle; arrow keys move it too -->
	<button
		type="button"
		class="parasol-focus text-muted-foreground flex h-8 w-5 items-center justify-center rounded-md"
		class:cursor-grab={!dragging}
		class:cursor-grabbing={dragging}
		style="touch-action: none"
		{@attach shellTooltip('Drag to Move')}
		aria-label="Move the toolbar"
		onpointerdown={grab}
		onkeydown={nudge}
	>
		<ParasolIcon name="lucide:grip-vertical" class="size-4" />
	</button>
	<div class="flex gap-0.5" role="group" aria-label="Tool">
		{#each TOOLS as t (t.id)}
			<Button
				variant="ghost"
				size="icon-sm"
				class="size-8 {PRESSED}"
				aria-pressed={markup.tool === t.id}
				{@attach shellTooltip({ text: t.label, keys: t.key })}
				aria-label={t.label}
				onclick={() => setTool(t.id)}
				data-testid="markup-tool-{t.id}"
			>
				<ParasolIcon name={t.icon} class="size-4" />
			</Button>
		{/each}
	</div>
	<div class="bg-border mx-0.5 h-5 w-px"></div>
	<Button
		variant="ghost"
		size="sm"
		class="h-8 px-2.5 tabular-nums"
		aria-expanded={markup.listOpen}
		{@attach shellTooltip('Marks')}
		aria-label="{count} marks"
		onclick={() => {
			markup.listOpen = !markup.listOpen;
			markup.settingsOpen = false;
		}}
		data-testid="markup-count"
	>
		<ParasolIcon name="lucide:list" class="size-4" />{count}
	</Button>
	{#if canSend}
		<Button variant="ghost" size="icon-sm" class="size-8" disabled={!count} {@attach shellTooltip('Copy Prompt')} aria-label="Copy Prompt" onclick={copyPrompt} data-testid="markup-copy">
			<ParasolIcon name="lucide:clipboard-copy" class="size-4" />
		</Button>
		<Button size="sm" class="h-8 px-2.5" disabled={!count || markup.sending} {@attach shellTooltip(`${markupConfig.send?.label ?? 'Send'}: ${sendWhat()}`)} aria-label={markupConfig.send?.label ?? 'Send'} onclick={send} data-testid="markup-send">
			<ParasolIcon name={markup.sending ? 'lucide:loader-circle' : 'lucide:send'} class="size-4 {markup.sending ? 'animate-spin' : ''}" /><span class="parasol-markup-tool-label">{markupConfig.send?.label ?? 'Send'}</span>
		</Button>
		<Button
			variant="ghost"
			size="icon-sm"
			class="size-8 {PRESSED}"
			aria-pressed={markup.settingsOpen}
			{@attach shellTooltip('Send Settings')}
			aria-label="Send settings"
			onclick={() => {
				markup.settingsOpen = !markup.settingsOpen;
				markup.listOpen = false;
			}}
			data-testid="markup-send-settings-button"><ParasolIcon name="lucide:settings-2" /></Button
		>
	{:else}
		<Button size="sm" class="h-8 px-2.5" disabled={!count} {@attach shellTooltip('Copy every mark as one prompt')} aria-label="Copy Prompt" onclick={copyPrompt} data-testid="markup-copy">
			<ParasolIcon name="lucide:clipboard-copy" class="size-4" /><span class="parasol-markup-tool-label">Copy Prompt</span>
		</Button>
	{/if}
	<Button variant="ghost" size="icon-sm" class="size-8" {@attach shellTooltip({ text: 'Turn Off Markup (your marks stay)', keys: ['⌥', '⇧', 'M'] })} aria-label="Turn off markup" onclick={() => setMarkup(false)} data-testid="markup-off"><ParasolIcon name="lucide:x" /></Button>
</div>
{#if (passing && markup.tool) || flash || notSaved}
	<div class="bg-foreground text-background text-label pointer-events-none fixed z-[2147483005] rounded px-2 py-0.5" style="left: {tbPos.x + 8}px; bottom: {vh - tbPos.y + 6}px; max-width: {vw - tbPos.x - 16}px" role="status" data-testid="markup-flash">
		{flash ?? (notSaved ? NOT_SAVED : 'Using the app')}
	</div>
{/if}

<style>
	.parasol-markup-hover {
		background: color-mix(in oklab, var(--ring) 18%, transparent);
		box-shadow: 0 0 0 1.5px var(--ring);
	}
	.parasol-markup-hover.selected {
		background: color-mix(in oklab, var(--ring) 10%, transparent);
		box-shadow: 0 0 0 2px var(--ring);
	}
	.parasol-markup-hover.selected,
	.parasol-markup-pin {
		transition: opacity var(--parasol-duration-fast) var(--parasol-ease-standard);
	}
	.parasol-markup-hover.scrubbing,
	.parasol-markup-pin.scrubbing {
		opacity: 0;
	}
	.parasol-markup-panel {
		box-shadow: var(--parasol-shadow-part-tools-list);
	}
	.parasol-markup-inline {
		field-sizing: content;
		color: var(--foreground);
		background: var(--background);
		box-shadow:
			0 0 0 2px var(--ring),
			var(--parasol-shadow-part-float-bar);
	}
	.parasol-markup-bubble {
		background: var(--foreground);
		color: var(--background);
		opacity: 0.92;
	}
	.parasol-markup-bubble:hover,
	.parasol-markup-bubble:focus-within,
	.parasol-markup-bubble.front {
		opacity: 1;
	}
	/* The tip brought to the front stands out by its fill; the rest stay a little see-through. */
	.parasol-markup-bubble.front {
		background: color-mix(in oklab, var(--foreground) 88%, var(--ring));
	}
	.parasol-markup-line {
		stroke: var(--foreground);
		fill: var(--foreground);
		stroke-width: 1;
		opacity: 0.45;
	}
	.parasol-markup-line.on {
		stroke: var(--ring);
		fill: var(--ring);
		stroke-width: 1.5;
		opacity: 1;
	}
	/* While one tip is hovered the rest fade, so its line is easy to follow. */
	.parasol-markup-bubble.dim,
	.parasol-markup-line.dim {
		opacity: 0.1;
	}
	.parasol-markup-tip-field {
		field-sizing: content;
		max-width: 18rem;
		/* Grows with its text to this, then scrolls inside. */
		max-height: min(40vh, 12rem);
		overflow-y: auto;
		overscroll-behavior-y: none;
		color: var(--foreground);
		background: var(--background);
	}
	.parasol-markup-tip-muted {
		color: color-mix(in oklab, var(--background) 70%, transparent);
	}
	.parasol-markup-tip-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.5rem;
		height: 1.5rem;
		flex-shrink: 0;
		border-radius: var(--radius-sm);
		color: color-mix(in oklab, var(--background) 80%, transparent);
	}
	.parasol-markup-tip-btn:hover,
	.parasol-markup-tip-btn:focus-visible {
		background: color-mix(in oklab, var(--background) 18%, transparent);
		color: var(--background);
	}
	.parasol-markup-tip-btn :global(svg) {
		width: 0.875rem;
		height: 0.875rem;
	}
	:global(html[data-markup-tips] [data-slot='tooltip-content']) {
		display: none;
	}
	.parasol-markup-pin {
		background: var(--ring);
		color: var(--background);
	}
	.parasol-markup-pin.note {
		background: var(--parasol-hue-amber);
		color: var(--foreground);
	}
	/* A part the insert line added keeps a line's height while it has no words yet. */
	:global([data-markup-blank]) {
		min-height: 1lh;
	}
	/* Grows with its text to a cap, then scrolls inside; in the Note panel it gives way first, so the
	   panel stays in the window with Save in view. */
	.parasol-markup-field {
		field-sizing: content;
		min-height: 2rem;
		max-height: min(50vh, 24rem);
		overflow-y: auto;
		overscroll-behavior-y: none;
	}
	@media (hover: hover) {
		.parasol-markup-mark:hover {
			background: var(--parasol-tint-hover);
		}
	}
	/* Copy Prompt (or Send) shows its name when the window has room for it; on a phone it's its icon. */
	.parasol-markup-tool-label {
		display: none;
	}
	@media (min-width: 480px) {
		.parasol-markup-tool-label {
			display: inline;
		}
	}
	.parasol-markup-shot {
		max-height: 160px;
		object-fit: contain;
		background: var(--muted);
	}
	.parasol-markup-state {
		background: var(--muted);
		color: var(--foreground);
	}
	.parasol-markup-state[data-state='done'] {
		background: color-mix(in oklab, var(--parasol-hue-green) 25%, transparent);
	}
	.parasol-markup-state[data-state='fixing'],
	.parasol-markup-state[data-state='picked up'] {
		background: color-mix(in oklab, var(--ring) 22%, transparent);
	}
</style>
