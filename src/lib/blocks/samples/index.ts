/**
 * The sample databases (Add Sample Databases): Tasks, and the first 151 Pokémon from PokéAPI
 * (pokeapi.co), each with its sprite as its page icon and its official artwork as its page cover.
 * The pictures are read from PokéAPI's sprites repository when they're shown.
 */
import { groupBy, makeView, type Field, type ViewConfig } from '@parasolui/views/core'
import type { Hue } from '@parasolui/tokens/hues'
import { PAGE_FIELDS, type DbSeed } from '../databases.svelte'

const day = (n: number) => {
	const d = new Date()
	d.setDate(d.getDate() + n)
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })

/** The Projects sample: three projects the sample tasks belong to (the tasks' Project relation is added once both exist). */
export function projectsSeed(): DbSeed {
	const fields: Field[] = [
		{ id: 'name', name: 'Name', type: 'text', primary: true },
		{
			id: 'status',
			name: 'Status',
			type: 'choice',
			options: [
				{ id: 'planned', label: 'Planned', hue: 'gray' },
				{ id: 'active', label: 'Active', hue: 'blue' },
				{ id: 'done', label: 'Done', hue: 'green' },
			],
		},
		...PAGE_FIELDS,
	]
	const rows = [
		{ id: 'p1', values: { name: 'Newsletter launch', status: 'active', icon: '📰' } },
		{ id: 'p2', values: { name: 'Home repairs', status: 'active', icon: '🏠' } },
		{ id: 'p3', values: { name: 'Lisbon trip', status: 'planned', icon: '✈️' } },
	]
	return { fields, rows, views: (f) => [makeView(f, { name: 'Projects', kind: 'table' })] }
}
/** Which sample project each sample task belongs to (task row → project row). */
export const TASK_PROJECTS: Record<string, string> = { t1: 'p1', t2: 'p1', t3: 'p1', t4: 'p1', t14: 'p1', t7: 'p2', t8: 'p2', t9: 'p2', t13: 'p2', t6: 'p3', t10: 'p3' }

export function tasksSeed(): DbSeed {
	const fields: Field[] = [
		{ id: 'name', name: 'Name', type: 'text', primary: true },
		{
			id: 'status',
			name: 'Status',
			type: 'choice',
			defaultOption: 'todo',
			options: [
				{ id: 'todo', label: 'To Do', hue: 'gray', group: 'open' },
				{ id: 'doing', label: 'Doing', hue: 'blue', group: 'started' },
				{ id: 'done', label: 'Done', hue: 'green', group: 'finished' },
			],
			optionGroups: [
				{ id: 'open', label: 'To-do', hue: 'gray', counts: 'unchecked' },
				{ id: 'started', label: 'In progress', hue: 'blue', counts: 'between' },
				{ id: 'finished', label: 'Complete', hue: 'green', counts: 'checked' },
			],
		},
		{ id: 'due', name: 'Due', type: 'date', dateFormat: 'relative', icon: 'lucide:calendar' },
		{
			id: 'priority',
			name: 'Priority',
			type: 'choice',
			icon: 'lucide:flag',
			options: [
				{ id: 'high', label: 'High', hue: 'red' },
				{ id: 'medium', label: 'Medium', hue: 'amber' },
				{ id: 'low', label: 'Low', hue: 'gray' },
			],
		},
		{
			id: 'labels',
			name: 'Labels',
			type: 'multi',
			icon: 'lucide:tag',
			options: [
				{ id: 'writing', label: 'Writing', hue: 'violet' },
				{ id: 'home', label: 'Home', hue: 'orange' },
				{ id: 'errand', label: 'Errand', hue: 'teal' },
				{ id: 'quick', label: 'Quick', hue: 'sky' },
			],
		},
		...PAGE_FIELDS,
	]
	const T: [string, string, number | null, string | null, string[], string?][] = [
		['Write the welcome email', 'doing', 0, 'high', ['writing'], '✉️'],
		['Outline the first three issues', 'todo', 3, 'high', ['writing']],
		['Pick a newsletter platform', 'done', -9, 'high', ['quick']],
		['Design the header image', 'todo', 2, 'medium', []],
		['Book the dentist', 'todo', 1, 'low', ['errand', 'quick'], '🦷'],
		['Renew the passport', 'todo', 12, 'medium', ['errand']],
		['Fix the kitchen tap', 'doing', 4, 'medium', ['home'], '🔧'],
		['Order paint samples', 'todo', 6, 'low', ['home']],
		['Measure the hallway', 'done', -3, 'low', ['home', 'quick']],
		['Plan the Lisbon trip', 'todo', 20, 'medium', [], '✈️'],
		['Read chapter 4', 'todo', null, null, []],
		['Back up the laptop', 'done', -1, 'high', ['quick']],
		['Call the landlord', 'todo', -1, 'high', ['errand']],
		['Draft the reading list page', 'todo', 9, 'low', ['writing']],
	]
	const rows = T.map(([name, status, due, priority, labels, icon], i) => ({ id: `t${i + 1}`, values: { name, status, due: due === null ? null : day(due), priority, labels, icon: icon ?? null } }))
	return {
		fields,
		rows,
		bodies: { t1: { type: 'doc', content: [p('Keep it short: who you are, what they’ll get, and how often.')] } },
		views: (f) => {
			const board = makeView(f, { name: 'Board', kind: 'board' })
			groupBy(board, f.find((x) => x.id === 'status') ?? null)
			return [makeView(f, { name: 'All tasks', kind: 'table' }), board, makeView(f, { name: 'Calendar', kind: 'calendar' }), makeView(f, { name: 'List', kind: 'list' })]
		},
	}
}

const TYPE_HUES: Record<string, Hue> = { normal: 'gray', fire: 'orange', water: 'blue', electric: 'yellow', grass: 'green', ice: 'cyan', fighting: 'red', poison: 'purple', ground: 'amber', flying: 'sky', psychic: 'pink', bug: 'lime', rock: 'brown', ghost: 'indigo', dragon: 'violet', dark: 'slate', steel: 'slate', fairy: 'rose' }
const SPRITES = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon'
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1)

type Mon = { n: number; name: string; types: string[]; h: number; w: number; hp: number; atk: number; def: number; spa: number; spd: number; spe: number; genus: string; color: string; legendary: boolean; text: string }

export async function pokemonSeed(): Promise<DbSeed> {
	const mons = (await import('./pokemon.json')).default as Mon[]
	const types = [...new Set(mons.flatMap((m) => m.types))]
	const num = (id: string, name: string): Field => ({ id, name, type: 'number' })
	const fields: Field[] = [
		{ id: 'name', name: 'Name', type: 'text', primary: true },
		{ id: 'number', name: 'No.', type: 'number', icon: 'lucide:hash' },
		{ id: 'types', name: 'Type', type: 'multi', options: types.map((t) => ({ id: t, label: cap(t), hue: TYPE_HUES[t] ?? 'gray' })) },
		{ id: 'species', name: 'Species', type: 'text' },
		{ id: 'art', name: 'Artwork', type: 'image', readOnly: true },
		num('height', 'Height (m)'),
		num('weight', 'Weight (kg)'),
		num('hp', 'HP'),
		num('attack', 'Attack'),
		num('defense', 'Defense'),
		num('spAttack', 'Sp. Atk'),
		num('spDefense', 'Sp. Def'),
		num('speed', 'Speed'),
		{ id: 'legendary', name: 'Legendary', type: 'checkbox' },
		...PAGE_FIELDS,
	]
	const art = (m: Mon) => ({ src: `${SPRITES}/other/official-artwork/${m.n}.png`, title: m.name, width: 475, height: 475, credit: { text: 'PokéAPI', url: 'https://pokeapi.co' } })
	return {
		fields,
		rows: mons.map((m) => ({
			id: `p${m.n}`,
			values: { name: m.name, number: m.n, types: m.types, species: m.genus, art: art(m), height: m.h, weight: m.w, hp: m.hp, attack: m.atk, defense: m.def, spAttack: m.spa, spDefense: m.spd, speed: m.spe, legendary: m.legendary, icon: `${SPRITES}/${m.n}.png`, cover: art(m) },
		})),
		bodies: Object.fromEntries(mons.map((m) => [`p${m.n}`, { type: 'doc', content: [p(m.text)] }])),
		views: (f): ViewConfig[] => {
			const gallery = makeView(f, { name: 'Pokédex', kind: 'gallery' })
			gallery.gallery = { ...gallery.gallery, cover: 'art', fit: 'contain' }
			// A card shows the name, type and species; the numbers are in the table and on the page.
			gallery.fields = gallery.fields.map((x) => ({ ...x, hidden: !['name', 'types', 'species'].includes(x.id) || undefined }))
			const byType = makeView(f, { name: 'By type', kind: 'board' })
			groupBy(byType, f.find((x) => x.id === 'types') ?? null)
			return [gallery, makeView(f, { name: 'Table', kind: 'table' }), byType]
		},
	}
}
