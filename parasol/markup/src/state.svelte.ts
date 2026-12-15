/**
 * Markup mode (dev builds only): a toolbar for changing an app's words in place, reading the hidden
 * ones (tooltips, labels), trying styles and pinning notes, then copying it all as one note for
 * Claude to make the changes in the source. Everything here stays in this browser.
 *
 * The app sets it up once with `configureMarkup` (MarkupMode does it from its props); the defaults
 * suit an app on `markup()`'s Vite plugin (`@parasolui/markup/vite`).
 */
import type { Kind } from './fields';
import type { Pick } from './pick';

export type Tool = 'text' | 'inspect' | 'tips' | 'note' | 'style';

/** A CSS property a Style mark changed: its computed value before, and the value tried. */
export type StyleChange = { from: string; to: string };

/**
 * What a mark is: new words (`edit`), a note, a style tried, or a new element made by duplicating
 * one (`duplicate`).
 */
export type MarkKind = 'edit' | 'note' | 'style' | 'duplicate';

/** The attribute on a copy Duplicate put in the page, holding its mark's id. */
export const COPY_ATTR = 'data-markup-copy';

export type Mark = {
	id: string;
	kind: MarkKind;
	/** For an edit: which field, the attribute it lives in, and its words before and after. A new
	 * tooltip has no words before (`from` is empty). For a duplicate: the words of the element it
	 * was copied from (`from`) and the words typed into the copy (`to`). */
	field?: Kind;
	attr?: string;
	from?: string;
	to?: string;
	/** For a note: what it says, and the tooltip it's about when it's about one. */
	note?: string;
	on?: 'tooltip';
	tip?: string;
	/** For a style mark: each CSS property tried on the part, by name (`font-family`). */
	styles?: Record<string, StyleChange>;
	/** For a duplicate of a copy: the id of the duplicate mark whose copy it goes after. Without it, a
	 * duplicate goes after the element at its Source. */
	after?: string;
	/** For a duplicate: it goes before that element (or copy) rather than after it. A part added
	 * from the Text tool's insert line above a part has it. */
	before?: boolean;
	/** The part it's about, as a person would name it. */
	element: string;
	/** Its tag in the template (`file:line:column`), and the component call sites above it. */
	at: string | null;
	usedFrom: string[];
	/** Where the old words appear in the source, found when the mark is made. */
	lives?: string[];
	/** A little of the part's text, to find it again (a note's pin, a new tooltip) after a reload. */
	quote?: string;
	created: string;
	/** For a note made by picking a part: its component chain, source line, selector, box and the
	 * window's size. Its screenshot, when there is one, is kept apart (`shots.ts`), by the mark's id. */
	pick?: Pick;
	shot?: boolean;
};

/** Where a note the agent was sent has got to, as the agent reports it. */
export type AgentState = 'queued' | 'picked up' | 'fixing' | 'done';

/** A mark that was sent: when, the task it became, and what the agent says of it. */
export type SentMark = Mark & {
	sentAt: string;
	task?: { id: string; label: string; href?: string };
	agent?: boolean;
	state?: AgentState;
	message?: string;
};

/** One of Send's settings, shown in Markup's Send settings and kept in this browser. */
export type SendOption =
	| { id: string; label: string; tip?: string; type: 'switch'; default: boolean }
	| {
			id: string;
			label: string;
			tip?: string;
			type: 'select';
			/** The value until one is picked (a function: asked each time, for choices that load later). */
			default: string | (() => string);
			/** The choices (value and label), asked for each time the settings open. */
			choices: () => { value: string; label: string }[];
			/** Shown only while this switch is on. */
			when?: string;
	  };

export type SendSettings = Record<string, boolean | string>;

/** What became of one sent note: its task, whether the agent has it, or why it failed. */
export type SendResult = { id: string; ok: boolean; task?: { id: string; label: string; href?: string }; agent?: boolean; error?: string };

/** A note as Send hands it to the app: the mark, its screenshot, and where it was made. */
export type SendNote = {
	id: string;
	mark: Mark;
	/** The note's first line, for a title. */
	title: string;
	text: string;
	element: string;
	source: string | null;
	chain: string[];
	selector: string | null;
	box: { x: number; y: number; width: number; height: number } | null;
	viewport: { width: number; height: number; dpr: number };
	url: string;
	theme: 'light' | 'dark';
	created: string;
	shot: Blob | null;
	/** The note as Copy Prompt would give it. */
	report: string;
};

/**
 * Send: what Markup's Send button does with the queued notes. The app does the sending (tasks, an
 * agent's inbox) and says what became of each; sent notes leave the queue for the Sent list.
 */
export type MarkupSend = {
	/** The settings Send shows (each remembered). */
	options?: SendOption[];
	onsend: (notes: SendNote[], settings: SendSettings) => Promise<SendResult[]>;
	/** Where the agent has got to with these notes (by id); asked every few seconds while some aren't done. */
	status?: (ids: string[]) => Promise<Record<string, { state: AgentState; message?: string; at?: string }>>;
	/** Send's button label. Default "Send". */
	label?: string;
};

export type MarkupOptions = {
	/** The app's name, for the copied note's heading. Default: the page's title. */
	app?: string;
	/** Where the marks and the toolbar's place are kept in localStorage. Default `parasol-markup`. */
	storageKey?: string;
	/**
	 * The dev server's search for where some words live (`?q=` → `["file:line", …]`), or null for
	 * none. Default `/__markup/find`, which `markup()`'s Vite plugin serves, on the dev server only:
	 * a build has no search unless it names one.
	 */
	find?: string | null;
	/**
	 * The folder the dev server runs in, from the repo's root (`apps/catalog`), so a part's source is
	 * named from the root, the way the search names it. Default: what `markup()` tells the page.
	 */
	base?: string;
	/**
	 * The repo's folder on this machine, so a file outside the app (a kit part's) is named from the
	 * repo's root too. Default: what `markup()` tells the page on the dev server.
	 */
	repo?: string;
	/**
	 * Files whose parts are shared building blocks (a dependency, the UI kit): a part made there is
	 * named by where the app's own code uses it. Default: node_modules and `packages/ui/src/`.
	 */
	library?: (file: string) => boolean;
	/** The language tag of the copied note's JSON block. Default `markup-marks`. */
	fence?: string;
	/** What Send does with the queued notes; without it there's no Send button. */
	send?: MarkupSend;
};

declare const __PARASOL_MARKUP_BASE__: string | undefined;
declare const __PARASOL_MARKUP_REPO__: string | undefined;

const defaultLibrary = (file: string) => /(^|\/)node_modules\/|(^|\/)packages\/ui\/src\//.test(file);

export const markupConfig = {
	app: '',
	storageKey: 'parasol-markup',
	// `import.meta.env.DEV` is false in a build, which drops the dev server's address.
	find: (import.meta.env.DEV ? '/__markup/find' : null) as string | null,
	base: typeof __PARASOL_MARKUP_BASE__ === 'string' ? __PARASOL_MARKUP_BASE__ : '',
	repo: typeof __PARASOL_MARKUP_REPO__ === 'string' ? __PARASOL_MARKUP_REPO__ : '',
	library: defaultLibrary,
	fence: 'markup-marks',
	send: null as MarkupSend | null
};

type Saved = { on: boolean; tool: Tool | null; pos: { x: number; y: number } | null; marks: Mark[]; sent: SentMark[]; settings: SendSettings };
const EMPTY: Saved = { on: false, tool: null, pos: null, marks: [], sent: [], settings: {} };
/** How many sent notes the Sent list keeps. */
export const SENT_KEEP = 200;

function load(): Saved {
	try {
		return { ...EMPTY, ...JSON.parse(localStorage.getItem(markupConfig.storageKey) ?? '{}') };
	} catch {
		return { ...EMPTY };
	}
}

export const markup = $state({
	...EMPTY,
	/** The list of marks is open over the toolbar. */
	listOpen: false,
	/** Send's settings are open over the toolbar. */
	settingsOpen: false,
	/** The Note tool was taken up for one pick (⌥⇧I): it's put down once that note is saved. */
	once: false,
	/** A Send is under way. */
	sending: false,
	/** Bumped when another window changes what's kept, so open views read it again. */
	version: 0
});

/** Send's settings, each option's default filled in. */
export function sendSettings(): SendSettings {
	const out: SendSettings = {};
	for (const o of markupConfig.send?.options ?? []) {
		const saved = markup.settings[o.id];
		out[o.id] = saved !== undefined && saved !== '' ? saved : typeof o.default === 'function' ? o.default() : o.default;
	}
	return { ...markup.settings, ...out };
}

/** Sets markup mode up for this app and reads what it kept from last time. */
export function configureMarkup(options: MarkupOptions = {}) {
	const { app, storageKey, find, base, repo, library, fence, send } = options;
	if (send !== undefined) markupConfig.send = send;
	if (app !== undefined) markupConfig.app = app;
	if (find !== undefined) markupConfig.find = find;
	if (base !== undefined) markupConfig.base = base;
	if (repo !== undefined) markupConfig.repo = repo;
	if (library !== undefined) markupConfig.library = library;
	if (fence !== undefined) markupConfig.fence = fence;
	if (storageKey !== undefined) markupConfig.storageKey = storageKey;
	Object.assign(markup, load());
}

export function saveMarkup() {
	try {
		const { on, tool, pos, marks, sent, settings } = markup;
		localStorage.setItem(markupConfig.storageKey, JSON.stringify({ on, tool, pos, marks, sent: sent.slice(-SENT_KEEP), settings }));
	} catch {
		// Private windows can refuse storage; markup still works until the page reloads.
	}
}

export function setMarkup(on: boolean) {
	markup.on = on;
	if (!on) markup.listOpen = false;
	saveMarkup();
}

/** Takes up the Note tool for one pick (turning markup on): the next part clicked gets a note. */
export function pickNote() {
	markup.on = true;
	markup.tool = 'note';
	markup.once = true;
	markup.listOpen = false;
	markup.settingsOpen = false;
	saveMarkup();
}

/**
 * Keeps this window in step when another one (the dev tools window, another tab) changes the
 * queue, the Sent list or Send's settings. Returns a function that stops it.
 */
export function followMarkup(): () => void {
	if (typeof window === 'undefined') return () => {};
	const changed = (e: StorageEvent) => {
		if (e.key !== markupConfig.storageKey) return;
		const next = load();
		if (JSON.stringify(next.marks) !== JSON.stringify(markup.marks)) markup.marks = next.marks;
		if (JSON.stringify(next.sent) !== JSON.stringify(markup.sent)) markup.sent = next.sent;
		if (JSON.stringify(next.settings) !== JSON.stringify(markup.settings)) markup.settings = next.settings;
		markup.version++;
	};
	addEventListener('storage', changed);
	return () => removeEventListener('storage', changed);
}

/**
 * The marks without `id`, and without every copy made from its copy (a copy of a copy goes after
 * that copy, so it goes when that copy does).
 */
export function withoutMark(marks: Mark[], id: string): Mark[] {
	const gone = new Set([id]);
	for (const m of marks) if (m.kind === 'duplicate' && m.after && gone.has(m.after)) gone.add(m.id);
	return marks.filter((m) => !gone.has(m.id));
}

export const newId = () => Math.random().toString(36).slice(2, 10);
