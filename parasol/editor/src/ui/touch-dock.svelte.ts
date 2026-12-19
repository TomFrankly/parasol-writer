/**
 * On a touch screen the format bar sits just above the on-screen keyboard, centered on the visible
 * area, as Notion's and Google Docs' apps put theirs. Over the selection it would sit
 * on the system's own Cut / Copy / Paste menu and the selection handles, and the keyboard would
 * cover it whenever the selection is low on the page.
 *
 * The visible area is the visual viewport: when the keyboard is up it is shorter than the window
 * (iOS keeps the window's height and only the visual viewport shrinks), and it scrolls inside the
 * window. A `position: fixed` element is placed in the window's coordinates, so the dock adds the
 * visual viewport's offset.
 *
 */

/** True on a device whose main pointer is a finger. */
export const touchScreen = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** The gap between the bar and the keyboard's top (or the screen's bottom). */
const GAP = 8;

type Area = { left: number; top: number; width: number; height: number };

/**
 * The keyboard's height where the app is told it and the visual viewport does not shrink for it: a
 * native shell (a web view whose keyboard covers the page). 0 everywhere else.
 */
let covered = $state(0);
/** For a native shell: the height of the keyboard covering the page, 0 when it is down. */
export function setKeyboardInset(px: number) {
	covered = Math.max(0, px);
}

const read = (): Area => {
	const vv = typeof window === 'undefined' ? null : window.visualViewport;
	const full = globalThis.innerHeight ?? 0;
	// Where the visual viewport did shrink for the keyboard, the shell's height is not taken off again.
	if (vv) return { left: vv.offsetLeft, top: vv.offsetTop, width: vv.width, height: vv.height >= full - 1 ? vv.height - covered : vv.height };
	return { left: 0, top: 0, width: globalThis.innerWidth ?? 0, height: full - covered };
};

/**
 * The visible area, kept up to date while a component that reads it is mounted. Read on first use,
 * not as it's made: reading the visual viewport while a page mounts forces its first layout
 * early. With `active`, it follows the window only while `active()` is true (a menu docked on a
 * touch screen only), so a prop can turn it on and off.
 */
export function visibleArea(active: () => boolean = () => true) {
	let area = $state<Area | null>(null);
	$effect(() => {
		if (!active()) return;
		const vv = window.visualViewport;
		const update = () => (area = read());
		vv?.addEventListener('resize', update);
		vv?.addEventListener('scroll', update);
		window.addEventListener('resize', update);
		return () => {
			vv?.removeEventListener('resize', update);
			vv?.removeEventListener('scroll', update);
			window.removeEventListener('resize', update);
		};
	});
	return {
		get current() {
			// Read again when a shell reports its keyboard: no viewport event comes with it.
			return covered ? read() : (area ?? read());
		},
	};
}

/** Where a bar this size sits above the keyboard: `left` and `top` in window pixels. */
export function dockAboveKeyboard(area: Area, width: number, height: number) {
	return {
		left: Math.max(area.left + GAP, area.left + (area.width - width) / 2),
		top: area.top + area.height - height - GAP,
	};
}

/**
 * True where the app has turned on the VirtualKeyboard API's `overlaysContent` (Chrome and Edge on
 * Android): the keyboard then covers the page without shrinking the visual viewport, and
 * `env(keyboard-inset-height)` is its height. Safari and Firefox have no such API.
 */
export function keyboardOverlaid(): boolean {
	const nav = typeof navigator === 'undefined' ? null : (navigator as Navigator & { virtualKeyboard?: { overlaysContent?: boolean } });
	return !!nav?.virtualKeyboard?.overlaysContent;
}

/** One tool of the keyboard toolbar, as a host outside the page draws it. */
/**
 * `menu` is a short list the host opens from the tool; `layer` is a second row of tools that takes
 * the bar's place, with a way back (Format: Bold, Italic, … Link); `grid` is a panel of choices the
 * host shows in the keyboard's place (Add block: every block, by group, with its Lucide icon name).
 */
export type KeyboardTool = {
	id: string;
	label: string;
	pressed?: boolean;
	disabled?: boolean;
	menu?: { id: string; label: string; pressed?: boolean }[];
	layer?: KeyboardTool[];
	grid?: { id: string; label: string; group?: string; icon?: string }[];
	card?: KeyboardCardItem[];
};
/**
 * A row of a tool's card (More: the block's own actions), which a host draws as a sheet. `group`
 * sets rows apart; `items` is a second page (Turn into, Color); `color` and `tint` are CSS colors
 * for a swatch.
 */
export type KeyboardCardItem = {
	id: string;
	label: string;
	icon?: string;
	group?: string;
	pressed?: boolean;
	disabled?: boolean;
	destructive?: boolean;
	color?: string;
	tint?: string;
	items?: KeyboardCardItem[];
};
/**
 * Something outside the page that draws the keyboard toolbar: a native shell's own bar on the
 * keyboard. `show` is called with the tools whenever they change, and `run` does one (a tool's
 * id, or a menu entry's); `hide` when the page loses its keyboard.
 */
export type KeyboardToolbarHost = { show(tools: KeyboardTool[], run: (id: string) => void): void; hide(): void };
let host = $state.raw<KeyboardToolbarHost | null>(null);
/** Hands the keyboard toolbar to a host; with one set, PageEditor draws none of its own. */
export function setKeyboardToolbarHost(next: KeyboardToolbarHost | null) {
	host = next;
}
export const keyboardToolbarHost = () => host;
