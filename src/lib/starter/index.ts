/**
 * What a new workspace starts with: Welcome, which says how that type of workspace works and where
 * its notes are kept, and Block Examples, with one of every block. Both are written in Markdown. A
 * Markdown Files workspace gets them as files; Notes and Block Tree get the same text as documents.
 *
 * Loaded only when a workspace is made (roots.ts, block-tree.svelte.ts).
 */
import EXAMPLES from './examples.md?raw'
import { keptHere, onDevice, thisPlace } from '../place'
import { canPickFolders } from '../fs/handle-fs'
import { onPrivateCopy } from '../sync/sync.svelte'
import { isMacOs } from '@parasolui/ui/shortcut-keys'
import type { RootFS } from '../fs/types'

export const EXAMPLES_TITLE = 'Block Examples'
/** The examples' files, by the address the Markdown gives them. */
const FILES: Record<string, { url: string; type: string }> = {
	'attachments/parasol-writer.webp': { url: '/starter/parasol-writer.webp', type: 'image/webp' },
	'attachments/timer-bell.mp3': { url: '/sounds/timer-end.mp3', type: 'audio/mpeg' },
}
/** A shortcut as this computer writes it: ⌘P, or Ctrl + P. */
const key = (k: string) => (isMacOs() ? `⌘${k}` : `Ctrl + ${k}`)
const DOCS = 'https://github.com/TomFrankly/parasol-writer/blob/main/docs'

/** Set to `off`, a new workspace gets only its Welcome (the tests that count a workspace's notes). */
export const withExamples = (): boolean => {
	try {
		return localStorage.getItem('parasol-writer:starter-examples') !== 'off'
	} catch {
		return true
	}
}

export type Kept = 'folder' | 'private' | 'session' | 'notes' | 'blocks'

const warning = (text: string) => `> [!WARNING]\n> ${text}`
const lost = () => `clearing your browsing data deletes them, and some browsers clear out sites you haven’t visited in a while`

/** Where the notes are and what could happen to them. A folder of the person's own needs no warning. */
function keeping(kept: Kept): string {
	if (kept === 'folder') return 'They’re in the folder you picked, so you can open them in any other Markdown app, and back them up or sync them the way you do with your other files.'
	if (kept === 'session') return warning('These notes are only in this window, and they’re gone when you close it. To keep one, open **Settings** and click **Export**.')
	const vault = kept !== 'private'
	const backup = 'open **Settings**, go to **Backups** and '
	if (onDevice()) {
		const copy = vault ? `To keep a copy somewhere else, ${backup}tap **Download Backup**.` : 'To keep a copy somewhere else, open **Settings** and tap **Export All**.'
		return warning(`Your notes are only on ${thisPlace()}, and deleting the app deletes them. ${copy}${kept === 'notes' ? ` You can also [sync them through your own Cloudflare account](${DOCS}/sync.md).` : ''}`)
	}
	if (onPrivateCopy() && kept === 'notes') return warning('For now, your notes are only in this browser. To keep them on your account and get them on your other devices, open **Settings**, go to **Account** and turn on **Sync**.')
	const demo = onPrivateCopy() ? '' : 'This is a demo, so please don’t count on anything you save here sticking around. '
	const how = canPickFolders()
		? vault
			? `To keep a copy, ${backup}choose a folder on your computer. Writer backs up to it while you work.`
			: `To keep your notes for good, press ${key('O')} and open a folder on your computer instead.`
		: vault
			? `To keep a copy, ${backup}click **Download Backup**.`
			: 'To keep a copy, open **Settings** and click **Export All**. In Chrome or Edge on a computer, you can open a real folder instead.'
	return warning(`${demo}Your notes are only in this browser, and you could lose them: ${lost()}. ${how}`)
}

const END = 'Delete this note whenever you like.'
const press = () => (onDevice() ? 'Tap' : 'Click')

/** Welcome's text. `see`: the line that points to Block Examples, when there is one. */
export function welcome(kept: Kept, see: string | null): string {
	const examples = see ? [`- To see everything a ${kept === 'blocks' ? 'page' : 'note'} can hold, open ${see}.`] : []
	const slash = '- To add a heading, a to-do, an image or anything else, type `/` on an empty line and pick from the menu.'
	const find = (what: string) => (onDevice() ? `- To find ${what}, tap **Search**.` : `- To find ${what}, press ${key('P')}. ${key('K')} lists everything else Writer can do.`)
	const look = `- To change how Writer looks, ${press().toLowerCase()} **Theme**.`
	if (kept === 'blocks')
		return [
			`This workspace is a block tree. Pages go inside other pages, as deep as you like, and each page is made of blocks you can drag around. If you’ve used Notion, you’ll know your way around already. Your pages are kept in a database ${keptHere()}, so you don’t need an account.`,
			keeping(kept).replaceAll('Your notes are', 'Your pages are'),
			'## Try these first',
			[
				...examples,
				slash,
				'- To make a page inside this one, type `/page`. It shows up here and in the sidebar.',
				...(onDevice() ? [] : ['- To move a block, point at it and drag the handle on its left. Drop it beside another block to make columns.']),
				'- To collect things like tasks or books, type `/database`. You can show it as a table, a board, a list, a gallery or a calendar, and each row opens as a page.',
				find('a page'),
				look,
			].join('\n'),
			'## A page inside this one',
		].join('\n\n')
	if (kept === 'notes')
		return [
			`Your notes are kept in a database ${keptHere()}, so you don’t need an account. Everything you write here is saved as you type.`,
			keeping(kept),
			'## How it’s organized',
			[
				'- **Folders** hold your notes. Pick one in the sidebar to see what’s in it. You can put folders inside folders.',
				'- **Tags** pull together notes from different folders. Add them in **Note Info**, in the side pane, and they show up in the sidebar.',
				`- **All Notes** has everything, with what you edited last at the top.`,
			].join('\n'),
			'## Try these first',
			[...examples, slash, find('a note'), look].join('\n'),
			END,
		].join('\n\n')
	return [
		'Your notes are plain Markdown files. Everything you write here is saved as you type.',
		keeping(kept),
		'## How it’s organized',
		[
			`- Each note is a \`.md\` file, and its title is the file’s name. This one is \`Welcome.md\`.`,
			'- Folders in the sidebar are real folders. Drag a note onto one to move its file.',
			'- Images and recordings go in an `attachments` folder beside the note.',
			'- To tag a note, open **Note Info** in the side pane. Tags are saved at the top of the file, where apps like Obsidian look for them.',
		].join('\n'),
		'## Try these first',
		[...examples, slash, find('a note'), look].join('\n'),
		END,
	].join('\n\n')
}

const fileOf = async (at: string): Promise<File | null> => {
	const { url, type } = FILES[at]
	const res = await fetch(url).catch((): null => null)
	// A missing file is answered with the app's page (single-page-application).
	if (!res?.ok || res.headers.get('content-type')?.includes('html')) return null
	return new File([await res.arrayBuffer()], at.split('/').pop()!, { type })
}
/** The Markdown without the line that shows a file that couldn't be fetched (offline). */
const without = (md: string, at: string) => md.split('\n').filter((l) => !l.includes(`](${at}`)).join('\n')

/** Writes a Markdown workspace's first notes. Welcome goes last, so it's the newest, at the top of the list. */
export async function writeStarter(fs: RootFS, kept: 'folder' | 'private' | 'session'): Promise<void> {
	const examples = withExamples()
	if (examples) {
		let md = EXAMPLES
		for (const at of Object.keys(FILES)) {
			const file = await fileOf(at)
			if (file) await fs.writeBytes(at, file)
			else md = without(md, at)
		}
		await fs.write(`${EXAMPLES_TITLE}.md`, `---\ntags: [welcome]\n---\n${md}`)
	}
	await fs.write('Welcome.md', `---\ntags: [welcome]\n---\n${welcome(kept, examples ? `[[${EXAMPLES_TITLE}]]` : null)}\n`)
}

type Json = { type: string; attrs?: Record<string, unknown>; content?: Json[]; text?: string }

export const dataUrl = (file: File) =>
	new Promise<string>((resolve, reject) => {
		const r = new FileReader()
		r.onload = () => resolve(String(r.result))
		r.onerror = () => reject(r.error)
		r.readAsDataURL(file)
	})

async function docOf(md: string): Promise<Json> {
	const [{ fromMarkdown }, { pageSchema }] = await Promise.all([import('@parasolui/editor/markdown'), import('../blocks/page-schema')])
	return fromMarkdown(md, pageSchema).toJSON() as Json
}

/** Every node of `doc`, changed in place by `fn`. */
function each(doc: Json, fn: (n: Json) => void) {
	fn(doc)
	for (const n of doc.content ?? []) each(n, fn)
}

/**
 * The same two for a Notes or Block Tree workspace, as documents. `link` is Block Examples' id for
 * a mention. `save` keeps a file in the workspace (audio); an image is kept in the page's own text.
 */
export async function starterDocs(kept: 'notes' | 'blocks', link: string, save: (file: File) => Promise<string>): Promise<{ welcome: Json; examples: Json | null }> {
	const examples = withExamples()
	const HERE = 'BLOCKEXAMPLES'
	const first = await docOf(welcome(kept, examples ? `[${EXAMPLES_TITLE}](${HERE})` : null))
	each(first, (n) => {
		n.content = n.content?.map((c) => (c.type === 'text' && JSON.stringify(c).includes(`"${HERE}"`) ? { type: 'mention', attrs: { id: link, label: EXAMPLES_TITLE } } : c))
	})
	if (!examples) return { welcome: first, examples: null }
	let md = EXAMPLES
	const kepts = new Map<string, string>()
	for (const at of Object.keys(FILES)) {
		const file = await fileOf(at)
		if (file) kepts.set(at, file.type.startsWith('image/') ? await dataUrl(file) : await save(file))
		else md = without(md, at)
	}
	const doc = await docOf(md)
	each(doc, (n) => {
		const src = n.attrs?.src
		if (typeof src === 'string' && kepts.has(src)) n.attrs = { ...n.attrs, src: kepts.get(src) }
	})
	return { welcome: first, examples: doc }
}
