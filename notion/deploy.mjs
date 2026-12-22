/**
 * Puts Writer in your Notion, or updates it there. docs/notion.md is the guide.
 *
 *   npm run notion:deploy -- --page <link>     the first time: makes what's missing under that page
 *   npm run notion:deploy                      after that: builds and publishes the newest version
 *
 *   --notes <link>        use a notes database you already have (its missing properties are added)
 *   --preferences <link>  use a preferences database you already have
 *   --dry-run             say what would be made, and stop
 *
 * What it made is remembered in notion/.notion.json (git-ignored), so it can be run again after a
 * step that failed. It never sees the connection token: that's typed into the block, in Notion.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const ntn = resolve(here, 'node_modules/.bin/ntn')
const file = resolve(here, '.notion.json')
const VERSION = '2026-12-01'
const KEY = 'writer'

const NOTES = { title: ['Name', 'title'], folder: ['Folder', 'select'], tags: ['Tags', 'multi_select'], settings: ['Writer Settings', 'rich_text'] }
const PREFERENCES = { name: ['Name', 'title'], value: ['Value', 'rich_text'] }

const stop = (message) => {
	console.error(`\n${message}\n`)
	process.exit(1)
}
const { values: given } = parseArgs({ options: { page: { type: 'string' }, notes: { type: 'string' }, preferences: { type: 'string' }, 'dry-run': { type: 'boolean' } } })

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

const make = { notes: !given.notes && !kept.notes, preferences: !given.preferences && !kept.preferences }
if ((make.notes || make.preferences) && !given.page) stop('Which page should the databases go in? Give its link:\n\n  npm run notion:deploy -- --page <link to a Notion page>')

console.log([make.notes && '- Make a Notes database', make.preferences && '- Make a Preferences database', given.notes && !kept.notes && '- Use your notes database, adding the properties it’s missing', '- Build Writer and publish it as a custom block', kept.block ? '- Update the page it’s on' : '- Make a page with Writer on it'].filter(Boolean).join('\n'))
if (given['dry-run']) process.exit(0)

// ── The databases ──

const schema = (fields) => Object.fromEntries(Object.values(fields).map(([name, type]) => [name, { type, [type]: {} }]))
function database(title, fields) {
	const made = api('/v1/databases', 'POST', { parent: { type: 'page_id', page_id: idOf(given.page, '--page') }, title: [{ type: 'text', text: { content: title } }], initial_data_source: { properties: schema(fields) } })
	console.log(`Made ${title}: ${made.url}`)
	return made.data_sources[0].id
}
function sourceOf(link, what) {
	const id = idOf(link, what)
	const db = json(['api', `/v1/databases/${id}`, '--notion-version', VERSION], { may: true })
	return db?.data_sources?.[0]?.id ?? id
}
if (!kept.notes) keep({ notes: given.notes ? sourceOf(given.notes, '--notes') : database('Notes', NOTES) })
if (!kept.preferences) keep({ preferences: given.preferences ? sourceOf(given.preferences, '--preferences') : database('Preferences', PREFERENCES) })

/** Each property's id, by Writer's name for it. Ones the database doesn't have are added. */
function bind(key, source, fields) {
	let { properties } = api(`/v1/data_sources/${source}`)
	const find = ([name, type]) => (type === 'title' ? Object.values(properties).find((p) => p.type === 'title') : properties[name])
	const missing = Object.values(fields).filter((f) => !find(f))
	if (missing.length) {
		properties = api(`/v1/data_sources/${source}`, 'PATCH', { properties: schema(missing) }).properties
		console.log(`Added to ${key}: ${missing.map(([name]) => name).join(', ')}`)
	}
	const wrong = Object.values(fields).find((f) => find(f).type !== f[1])
	if (wrong) stop(`In your ${key} database, ${wrong[0]} is a ${find(wrong).type} property, and Writer needs it to be ${wrong[1]}. Rename yours, and run this again.`)
	return { key, data_source_id: source, property_ids_by_key: Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, find(f).id])) }
}
const bindings = [bind('notes', kept.notes, NOTES), bind('preferences', kept.preferences, PREFERENCES)]

// ── The block ──

const built = spawnSync(process.execPath, [resolve(here, 'pack.mjs')], { stdio: 'inherit' })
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
2. In its Content access tab, give it the Notes database and nothing else.
3. Open the page above, allow the addresses it asks for, and paste the connection’s token there. It stays in that browser. Don’t paste it into a chat or a file.`)
