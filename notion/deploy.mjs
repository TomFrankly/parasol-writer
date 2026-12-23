/**
 * Puts Writer in your Notion, or updates it there. docs/notion.md is the guide.
 *
 *   npm run notion:deploy -- --page <link>     the first time: makes what's missing under that page
 *   npm run notion:deploy                      after that: builds and publishes the newest version
 *
 *   --notes <link>               use a notes database you already have (its missing properties are added)
 *   --preferences <link>         use a preferences database you already have
 *   --tags new|<link>            tags are pages of a database of their own: a new one, or yours
 *   --folders new|<link>|tags    the same for folders; "tags": folders are pages of the tags database
 *   --folder-types "A,B"         with "tags": the Types that are folders (new ones get the first)
 *   --tag-type "C"               the Type a tag made in Writer gets
 *   --tags-property, --folders-property, --parent-property "Name"
 *                                which property to use, when it isn't the one it would pick
 *   --dry-run                    say what would be made or used, and stop
 *
 * What it made is remembered in notion/.notion.json (git-ignored), so it can be run again after a
 * step that failed. It never sees the connection token: that's typed into the block, in Notion.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { plan } from './plan.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const ntn = resolve(here, 'node_modules/.bin/ntn')
const file = resolve(here, '.notion.json')
const VERSION = '2026-12-01'
const KEY = 'writer'

const stop = (message) => {
	console.error(`\n${message}\n`)
	process.exit(1)
}
const text = { type: 'string' }
const { values: given } = parseArgs({ options: { page: text, notes: text, preferences: text, tags: text, folders: text, 'folder-types': text, 'tag-type': text, 'tags-property': text, 'folders-property': text, 'parent-property': text, 'dry-run': { type: 'boolean' } } })

function run(args, { cwd = here, show = false, may = false } = {}) {
	const r = spawnSync(ntn, args, { cwd, encoding: 'utf8', stdio: ['ignore', show ? 'inherit' : 'pipe', show ? 'inherit' : 'pipe'], shell: process.platform === 'win32' })
	if (r.status === 0) return r.stdout ?? ''
	if (may) return null
	stop(`\`ntn ${args.slice(0, 3).join(' ')}\` failed.\n${r.stderr ?? r.error?.message ?? ''}`.trimEnd())
}
const json = (args, options) => {
	const out = run(args, options)
	return out === null ? null : JSON.parse(out)
}
const api = (path, method = 'GET', body) => json(['api', path, '-X', method, '--notion-version', VERSION, ...(body ? ['-d', JSON.stringify(body)] : [])])
/** The id in a Notion link, or the id itself. */
const idOf = (link, what) => {
	const m = /([0-9a-f]{32})$/i.exec(link.split(/[?#]/)[0].replace(/\/$/, '').replaceAll('-', ''))
	return m ? m[1].toLowerCase() : stop(`${what} has to be a Notion link or id. This isn’t one: ${link}`)
}

// ── Ready? ──

if (!existsSync(ntn)) stop('Notion’s tools aren’t installed yet. Run: npm run notion:install')
if (run(['whoami', '--json'], { may: true }) === null) stop('You’re not signed in to Notion’s command line. Run this yourself, as it opens a browser:\n\n  notion/node_modules/.bin/ntn login')
const can = json(['workers', 'availability', '--json'])
if (can.workersAvailability !== 'enabled') stop(`Workers are off in this workspace (${can.workersAvailability}). A workspace owner can turn them on in Notion’s settings.`)
if (can.customBlocksAvailability !== 'enabled') stop(`Custom blocks are off in this workspace (${can.customBlocksAvailability}). A workspace owner can turn them on in Notion’s settings.`)
if (!can.canCreateWorker) stop('Your Notion account can’t make Workers in this workspace. Ask a workspace owner to allow it.')

const kept = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
const keep = (more) => writeFileSync(file, JSON.stringify(Object.assign(kept, more), null, '\t') + '\n')

// ── What to use, and what to make ──

function sourceOf(link, what) {
	const id = idOf(link, what)
	const db = json(['api', `/v1/databases/${id}`, '--notion-version', VERSION], { may: true })
	const all = db?.data_sources ?? []
	if (all.length > 1) stop(`${what} has more than one data source. Give the id of the one to use (in Notion: Manage data sources, then Copy data source ID): ${all.map((s) => s.name).join(', ')}`)
	return all[0]?.id ?? id
}
const read = (id) => {
	const s = api(`/v1/data_sources/${id}`)
	return { id: s.id, title: s.title?.map((t) => t.plain_text).join('') || 'Untitled', properties: s.properties }
}
const had = kept.setup ?? {}
const asked = {
	notes: given.notes ? sourceOf(given.notes, '--notes') : kept.notes,
	preferences: given.preferences ? sourceOf(given.preferences, '--preferences') : kept.preferences,
	tags: given.tags && given.tags !== 'new' ? sourceOf(given.tags, '--tags') : given.tags ? (had.tags ?? 'new') : had.tags,
	folders: given.folders && !['new', 'tags'].includes(given.folders) ? sourceOf(given.folders, '--folders') : given.folders === 'new' ? (had.folders && had.folders !== 'tags' ? had.folders : 'new') : (given.folders ?? (given['folder-types'] ? 'tags' : had.folders)),
	folderTypes: given['folder-types']?.split(',').map((t) => t.trim()).filter(Boolean) ?? had.folderTypes,
	tagType: given['tag-type'] ?? had.tagType,
	tagsProperty: given['tags-property'] ?? had.tagsProperty,
	foldersProperty: given['folders-property'] ?? had.foldersProperty,
	parentProperty: given['parent-property'] ?? had.parentProperty,
}
let todo
try {
	todo = plan(asked, read)
} catch (e) {
	stop(e.message)
}
if (todo.make.length && !given.page) stop('Which page should the databases go in? Give its link:\n\n  npm run notion:deploy -- --page <link to a Notion page>')
console.log([...todo.says, 'Build Writer and publish it as a custom block', kept.block ? 'Update the page it’s on' : 'Make a page with Writer on it'].map((line) => `- ${line}`).join('\n'))
if (given['dry-run']) process.exit(0)

// ── The databases ──

const ids = { ...todo.use }
// What was asked for, so a second try doesn't have to be told again.
keep({ setup: todo.setup })
for (const { key, title, properties } of todo.make) {
	const made = api('/v1/databases', 'POST', { parent: { type: 'page_id', page_id: idOf(given.page, '--page') }, title: [{ type: 'text', text: { content: title } }], initial_data_source: { properties } })
	ids[key] = made.data_sources[0].id
	console.log(`Made ${title}: ${made.url}`)
	// Kept at once, so a second try goes on from here.
	if (key === 'notes' || key === 'preferences') keep({ [key]: ids[key] })
	else keep({ setup: { ...kept.setup, [key]: ids[key] } })
}
keep({ notes: ids.notes, preferences: ids.preferences, setup: { ...todo.setup, ...(ids.tags && { tags: ids.tags }), folders: ids.folders ?? todo.setup.folders } })

const bindings = todo.bind.map(({ key, fields }) => {
	let { properties } = read(ids[key])
	const find = ({ name, type }) => (type === 'title' ? Object.values(properties).find((p) => p.type === 'title') : properties[name])
	const missing = Object.values(fields).filter((f) => !find(f))
	if (missing.length) {
		const config = (f) => (f.type === 'relation' ? { relation: { data_source_id: ids[f.to], type: 'dual_property', dual_property: { synced_property_name: f.back }, ...(f.one && { limit: 1 }) } } : { [f.type]: {} })
		properties = api(`/v1/data_sources/${ids[key]}`, 'PATCH', { properties: Object.fromEntries(missing.map((f) => [f.name, { type: f.type, ...config(f) }])) }).properties
		console.log(`Added to ${key}: ${missing.map((f) => f.name).join(', ')}`)
	}
	return { key, data_source_id: ids[key], property_ids_by_key: Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, find(f).id])) }
})

// ── The block ──

const built = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', resolve(here, 'pack.mjs')], { stdio: 'inherit', env: { ...process.env, WRITER_LAYOUT: JSON.stringify(todo.layout) } })
if (built.status) stop('The build failed.')
const deploy = resolve(here, 'deploy')
mkdirSync(deploy, { recursive: true })
const worker = resolve(deploy, 'workers.json')
if (kept.worker) writeFileSync(worker, JSON.stringify(kept.worker, null, 2) + '\n')
// (A first deploy that failed halfway may have made the Worker already: this then goes on with it.)
run(['workers', 'deploy', '--no-git', ...(existsSync(worker) ? [] : ['--name', 'Parasol Writer'])], { cwd: deploy, show: true })
keep({ worker: JSON.parse(readFileSync(worker, 'utf8')) })

const first = !kept.block
const page = json(['workers', 'customblocks', 'make', '--key', KEY, '--json', ...(kept.block ? ['--target', kept.block] : []), '--bindings', JSON.stringify(bindings)], { cwd: deploy })
keep({ block: page.block_id })

console.log(`\nWriter is at ${page.block_url}`)
if (first)
	console.log(`
Left to do, by you, in Notion:
1. Make a connection at https://app.notion.com/developers/connections that can read, update and insert content.
2. In its Content access tab, give it your notes database and nothing else.
3. Open the page above, allow the addresses it asks for, and paste the connection’s token there. It stays in that browser. Don’t paste it into a chat or a file.`)
