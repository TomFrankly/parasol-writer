/**
 * What slides over the app or sits on the keyboard in the phone app is iOS's own: a card to pick
 * one of a few things, and the search bar (ios/App/App/PhoneCards.swift). In a browser neither is
 * there, and the page draws its own.
 */
import { cardColors, isNativeApp } from '../native'

export type CardRow = { id: string; label: string; /** A Lucide icon's name, drawn as the system's nearest symbol. */ icon?: string; pressed?: boolean }
type Listener = { remove(): Promise<void> }
type CardsPlugin = { pick(options: { title: string; message?: string; rows: CardRow[]; colors: object }): Promise<{ id?: string }>; raiseKeyboard(options: { on: boolean }): Promise<void> }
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
