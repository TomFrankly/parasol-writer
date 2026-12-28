/**
 * What slides over the app or sits on the keyboard in the phone app is iOS's own: a card to pick
 * one of a few things, a page's menu, and the search bar (ios/App/App/PhoneCards.swift). In a browser neither is
 * there, and the page draws its own.
 */
import type { IconValue } from '@parasolui/ui/icon-value'
import type { KeyboardCardItem } from '@parasolui/editor/keyboard'
import { cardColors, isNativeApp } from '../native'

export type CardRow = { id: string; label: string; /** A Lucide icon's name, drawn as the system's nearest symbol. */ icon?: string; pressed?: boolean }
/** A row of a page's menu. A switch has `on`; a row with `items` opens onto them; any other runs, and the card goes unless it `stays`. */
export type MenuRow = {
	id: string
	label: string
	/** A Lucide icon's name, drawn as the system's nearest symbol. */
	icon?: string
	/** Rows next to each other with the same group sit in one box. */
	group?: string
	/** What it is set to, at its end. */
	value?: string
	on?: boolean
	pressed?: boolean
	disabled?: boolean
	destructive?: boolean
	/** On a computer: its keys, an icon of the thing itself (a folder's), and its test id when it isn't the menu's and the row's. */
	shortcut?: string | string[]
	picture?: IconValue
	testid?: string
	/** A CSS font stack its name is drawn in. */
	font?: string
	stays?: boolean
	/** How deep it sits in a tree. */
	level?: number
	/** A second thing to do with it, as a button at its end. The card goes. */
	more?: { label: string; icon: string; run: () => void }
	/** Taken away with a swipe. */
	remove?: { label: string; run: () => void }
	/** Asks for a line of text, and runs with it. */
	ask?: { title: string; placeholder?: string; text?: string; button: string; run: (text: string) => void }
	items?: MenuRow[]
	/** A row with nothing to run, open or switch is a fact, only read. */
	run?: () => void
}
/** A tab of a card, with its own rows. */
export type CardTab = { id: string; label: string; icon: string; /** Said when it has no rows. */ empty: string; rows: MenuRow[] }
type SentRow = Omit<MenuRow, 'run' | 'items' | 'more' | 'remove' | 'ask' | 'shortcut' | 'picture' | 'testid'> & { items?: SentRow[]; fact?: boolean; more?: object; remove?: object; ask?: object }
type SentTab = Omit<CardTab, 'rows'> & { rows: SentRow[] }
type Pressed = { id: string; act?: 'more' | 'remove' | 'tab'; text?: string }
type Listener = { remove(): Promise<void> }
type CardsPlugin = { prepare(options: { colors: object }): Promise<void>; menu(options: { title: string; rows?: SentRow[]; tabs?: SentTab[]; tab?: string; colors: object }): Promise<Partial<Pressed>>; updateMenu(options: { rows?: SentRow[]; tabs?: SentTab[] }): Promise<void>; addListener(event: 'press', heard: (pressed: Pressed) => void): Promise<Listener>; addListener(event: 'share', heard: () => void): Promise<Listener>; pick(options: { title: string; message?: string; rows: CardRow[]; colors: object }): Promise<{ id?: string }>; raiseKeyboard(options: { on: boolean }): Promise<void>; tick(): Promise<void>; copyImage(options: { data: string }): Promise<void>; shareFile(options: { data: string; name: string }): Promise<void>; photo(options: { data: string; x: number; y: number; width: number; height: number; label: string }): Promise<void> }
type SearchPlugin = {
	show(options: { text: string; placeholder: string }): Promise<void>
	hide(): Promise<void>
	blur(): Promise<void>
	addListener(event: 'change', heard: (now: { text: string }) => void): Promise<Listener>
	addListener(event: 'cancel', heard: () => void): Promise<Listener>
}

type ListBarPlugin = { show(): Promise<void>; hide(): Promise<void>; addListener(event: 'press', heard: (button: { id: string }) => void): Promise<Listener> }

let plugins: Promise<{ cards: CardsPlugin; search: SearchPlugin; list: ListBarPlugin }> | null = null
/** The open menu's rows: a press on the card is theirs. */
let openRows: (() => MenuRow[]) | null = null
/** A tab of the open card was picked. */
let openTab: ((id: string) => void) | null = null
/** Share on the open photo. */
let sharePhoto: (() => void) | null = null
const shell = () =>
	(plugins ??= import('@capacitor/core').then(({ registerPlugin }) => {
		const cards = registerPlugin<CardsPlugin>('PhoneCards')
		void cards.addListener('press', (pressed) => (pressed.act === 'tab' ? openTab?.(pressed.id) : openRows && runPressed(pressed, openRows())))
		void cards.addListener('share', () => sharePhoto?.())
		return { cards, search: registerPlugin<SearchPlugin>('PhoneSearchBar'), list: registerPlugin<ListBarPlugin>('PhoneListBar') }
	}))
function runPressed({ id, act, text }: Pressed, list: MenuRow[]) {
	const row = rowOf(id, list)
	if (text !== undefined) row?.ask?.run(text)
	else if (act === 'more' || act === 'remove') row?.[act]?.run()
	else row?.run?.()
}
function rowOf(id: string, list: MenuRow[]): MenuRow | undefined {
	for (const row of list) {
		const found = row.id === id ? row : row.items && rowOf(id, row.items)
		if (found) return found
	}
}

/** Has iOS make a card's views once, out of sight: the first card of a visit otherwise waits for that. */
export async function prepareCards(): Promise<void> {
	if (isNativeApp()) await (await shell()).cards.prepare({ colors: cardColors() }).catch(() => {})
}

/** Asks on a card: the row picked, null when it was put away, or undefined where there is no such card (a browser). */
export async function pickOnCard(ask: { title: string; message?: string; rows: CardRow[] }): Promise<string | null | undefined> {
	if (!isNativeApp()) return undefined
	try {
		const picked: { id?: string } | undefined = await (await shell()).cards.pick({ ...ask, colors: cardColors() })
		return picked?.id ?? null
	} catch {
		return undefined
	}
}

/** A page's menu on a card, until it is put away. `live` is handed what sends the rows again after they change. */
export async function menuOnCard(title: string, rows: () => MenuRow[], live: (update: (rows: MenuRow[]) => void) => void): Promise<void> {
	const { cards } = await shell()
	openRows = rows
	live((now) => void cards.updateMenu({ rows: sent(now) }))
	try {
		const picked: Partial<Pressed> | undefined = await cards.menu({ title, rows: sent(rows()), colors: cardColors() })
		if (picked?.id) runPressed({ ...picked, id: picked.id }, rows())
	} finally {
		if (openRows === rows) openRows = null
	}
}
const sent = (list: MenuRow[]): SentRow[] =>
	list.map(({ run, items, more, remove, ask, shortcut: _shortcut, picture: _picture, testid: _testid, ...row }) => ({
		...row,
		...(items && { items: sent(items) }),
		...(more && { more: { label: more.label, icon: more.icon } }),
		...(remove && { remove: { label: remove.label } }),
		...(ask && { ask: { title: ask.title, placeholder: ask.placeholder, text: ask.text, button: ask.button } }),
		...(!run && !items && !ask && row.on === undefined && { fact: true }),
	}))

/** A card with tabs, until it is put away: `tabs` is read again for what was pressed, and `tab` says which one is open. */
export async function tabsOnCard(title: string, tabs: () => CardTab[], tab: { open: string; pick: (id: string) => void }, live: (update: (tabs: CardTab[]) => void) => void): Promise<void> {
	const { cards } = await shell()
	const all = (list: CardTab[]): SentTab[] => list.map((t) => ({ ...t, rows: sent(t.rows) }))
	const rows = () => tabs().flatMap((t) => t.rows)
	openRows = rows
	openTab = tab.pick
	live((now) => void cards.updateMenu({ tabs: all(now) }))
	try {
		const picked: Partial<Pressed> | undefined = await cards.menu({ title, tabs: all(tabs()), tab: tab.open, colors: cardColors() })
		if (picked?.id) runPressed({ ...picked, id: picked.id }, rows())
	} finally {
		if (openRows === rows) (openRows = null), (openTab = null)
	}
}

/** Whether the page can bring the keyboard up with no tap in the text (the phone app): on only while a new note puts its caret in place. */
export async function mayRaiseKeyboard(on: boolean): Promise<void> {
	if (isNativeApp()) await (await shell()).cards.raiseKeyboard({ on })
}

/** A held block's menu, from the editor's own rows. */
export async function blockOnCard(title: string, rows: KeyboardCardItem[], press: (id: string) => void): Promise<void> {
	const drawn = (list: KeyboardCardItem[]): MenuRow[] => list.map(({ color: _color, tint: _tint, items, ...row }) => ({ ...row, icon: row.icon?.replace('lucide:', ''), ...(items ? { items: drawn(items) } : { run: () => press(row.id) }) }))
	// A caption, or a new line under the block, is typed next: the keyboard comes without a tap in the page.
	await mayRaiseKeyboard(true)
	try {
		await menuOnCard(title, () => drawn(rows), () => {})
	} finally {
		setTimeout(() => void mayRaiseKeyboard(false), 1000)
	}
}

/** A light tap of the phone's motor. */
export async function tick(): Promise<void> {
	await (await shell()).cards.tick()
}

const base64 = (blob: Blob) =>
	new Promise<string>((done, fail) => {
		const reader = new FileReader()
		reader.onload = () => done(String(reader.result).split(',')[1] ?? '')
		reader.onerror = () => fail(reader.error)
		reader.readAsDataURL(blob)
	})
export async function copyImage(png: Blob): Promise<boolean> {
	return (await shell()).cards.copyImage({ data: await base64(png) }).then(() => true, () => false)
}
/** The system's share sheet: Save Image, Messages, and the rest. */
export async function shareFile(file: Blob, name: string): Promise<boolean> {
	return (await shell()).cards.shareFile({ data: await base64(file), name }).then(() => true, () => false)
}

/** The longest side a photo is shown at: sharp zoomed in a few times, and quick to hand over. */
const SHOWN_PX = 2400
/** A photo on the whole screen, in iOS's own viewer. `share` hands on the file itself. */
export async function viewPhoto(img: HTMLImageElement, share: () => void): Promise<void> {
	const { naturalWidth: w, naturalHeight: h } = img
	const scale = Math.min(1, SHOWN_PX / Math.max(w, h))
	const copy = document.createElement('canvas')
	copy.width = Math.round(w * scale)
	copy.height = Math.round(h * scale)
	copy.getContext('2d')?.drawImage(img, 0, 0, copy.width, copy.height)
	// A look at a small copy: JPEG has no transparency, and is much quicker for a photo.
	const small = document.createElement('canvas')
	small.width = small.height = 32
	const look = small.getContext('2d', { willReadFrequently: true })
	look?.drawImage(copy, 0, 0, 32, 32)
	const { x, y, width, height } = img.getBoundingClientRect()
	try {
		const pixels = look?.getImageData(0, 0, 32, 32).data
		const png = !!pixels?.some((n, i) => i % 4 === 3 && n < 255)
		const data = copy.toDataURL(png ? 'image/png' : 'image/jpeg', 0.9).split(',')[1]
		sharePhoto = share
		await (await shell()).cards.photo({ data, x, y, width, height, label: img.alt })
	} catch {
		// Another site's picture can't be read: the page's own viewer shows it.
		;(await import('@parasolui/ui/lightbox')).openLightbox(img)
	} finally {
		if (sharePhoto === share) sharePhoto = null
	}
}

/** The system's search bar: it rises with the keyboard and stays above it. `on` hears what is typed. */
export async function searchBar(on: { change: (text: string) => void; cancel: () => void }): Promise<{ show(text: string): void; hide(): void; blur(): void; remove(): void } | null> {
	if (!isNativeApp()) return null
	const { search } = await shell()
	const heard = [await search.addListener('change', ({ text }) => on.change(text)), await search.addListener('cancel', on.cancel)]
	return {
		show: (text) => void search.show({ text, placeholder: 'Search notes' }),
		hide: () => void search.hide(),
		blur: () => void search.blur(),
		remove: () => (heard.forEach((l) => void l.remove()), void search.hide()),
	}
}

/** The lists whose bar is up: one goes as the next comes, in either order, and the bar stays through it. */
const barFor = new Set<object>()
/** The system's bar under the lists of notes: Home, Search and New. It is over the whole page, so it is up only while a list is what you see. */
export async function listBar(on: { home: () => void; search: () => void; new: () => void }): Promise<{ show(): void; hide(): void; remove(): void } | null> {
	if (!isNativeApp()) return null
	const { list } = await shell()
	const heard = await list.addListener('press', ({ id }) => on[id as keyof typeof on]?.())
	const me = {}
	const settle = () => queueMicrotask(() => void (barFor.size ? list.show() : list.hide()))
	const hide = () => (barFor.delete(me), settle())
	return { show: () => (barFor.add(me), settle()), hide, remove: () => (void heard.remove(), hide()) }
}
