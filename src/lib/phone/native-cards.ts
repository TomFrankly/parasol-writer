/**
 * What slides over the app or sits on the keyboard in the phone app is iOS's own: a card to pick
 * one of a few things, a page's menu, and the search bar (ios/App/App/PhoneCards.swift). In a browser neither is
 * there, and the page draws its own.
 */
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
	/** A CSS font stack its name is drawn in. */
	font?: string
	stays?: boolean
	items?: MenuRow[]
	run?: () => void
}
type SentRow = Omit<MenuRow, 'run' | 'items'> & { items?: SentRow[] }
type Listener = { remove(): Promise<void> }
type CardsPlugin = { menu(options: { title: string; rows: SentRow[]; colors: object }): Promise<{ id?: string }>; updateMenu(options: { rows: SentRow[] }): Promise<void>; addListener(event: 'press', heard: (row: { id: string }) => void): Promise<Listener>; pick(options: { title: string; message?: string; rows: CardRow[]; colors: object }): Promise<{ id?: string }>; raiseKeyboard(options: { on: boolean }): Promise<void> }
type SearchPlugin = {
	show(options: { text: string; placeholder: string }): Promise<void>
	hide(): Promise<void>
	blur(): Promise<void>
	addListener(event: 'change', heard: (now: { text: string }) => void): Promise<Listener>
	addListener(event: 'cancel', heard: () => void): Promise<Listener>
}

let plugins: Promise<{ cards: CardsPlugin; search: SearchPlugin }> | null = null
const shell = () => (plugins ??= import('@capacitor/core').then(({ registerPlugin }) => ({ cards: registerPlugin<CardsPlugin>('PhoneCards'), search: registerPlugin<SearchPlugin>('PhoneSearchBar') })))

/** Asks on a card: the row picked, null when it was put away, or undefined where there is no such card (a browser). */
export async function pickOnCard(ask: { title: string; message?: string; rows: CardRow[] }): Promise<string | null | undefined> {
	if (!isNativeApp()) return undefined
	try {
		return (await (await shell()).cards.pick({ ...ask, colors: cardColors() })).id ?? null
	} catch {
		return undefined
	}
}

/** A page's menu on a card, until it is put away. `live` is handed what sends the rows again after they change. */
export async function menuOnCard(title: string, rows: () => MenuRow[], live: (update: (rows: MenuRow[]) => void) => void): Promise<void> {
	const { cards } = await shell()
	const sent = (list: MenuRow[]): SentRow[] => list.map(({ run: _run, items, ...row }) => ({ ...row, ...(items && { items: sent(items) }) }))
	const find = (id: string, list = rows()): MenuRow | undefined => {
		for (const row of list) {
			const found = row.id === id ? row : row.items && find(id, row.items)
			if (found) return found
		}
	}
	const heard = await cards.addListener('press', ({ id }) => find(id)?.run?.())
	live((now) => void cards.updateMenu({ rows: sent(now) }))
	try {
		const { id } = await cards.menu({ title, rows: sent(rows()), colors: cardColors() })
		if (id) find(id)?.run?.()
	} finally {
		void heard.remove()
	}
}

/** Whether the page can bring the keyboard up with no tap in the text (the phone app): on only while a new note puts its caret in place. */
export async function mayRaiseKeyboard(on: boolean): Promise<void> {
	if (isNativeApp()) await (await shell()).cards.raiseKeyboard({ on })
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
