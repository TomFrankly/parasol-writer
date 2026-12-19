<!--
  @component
  The keyboard toolbar when a host outside the page draws it (`setKeyboardToolbarHost`,
  touch-dock.svelte.ts): a native shell's bar on the keyboard. It draws nothing. It tells the host
  which tools there are and which are pressed or off, and runs the one the host says was pressed,
  with the same commands as KeyboardToolbar.svelte. In a list the tools that move a row come first;
  Format is a second row (`layer`); More carries the block's own actions as a `card` for the host
  to draw, and opens the block's own menu for a host that doesn't.
-->
<script lang="ts">
	import type { EditorView } from 'prosemirror-view'
	import type { BlockKind } from '../extensions/block-commands'
	import { blockCard, blockItems, caretKind, hasCommand, insertBlock, markActive, pressKey, runBlockCard, runCommand, toggleMark, TOOLBAR_MARKS, turnInto, typeTrigger } from './keyboard-toolbar'
	import type { KeyboardTool, KeyboardToolbarHost } from './touch-dock.svelte'

	let {
		view,
		revision = 0,
		host,
		onlink,
		canLink,
		onpick,
	}: {
		view: EditorView
		revision?: number
		host: KeyboardToolbarHost
		onlink: () => void
		canLink: () => boolean
		/** Opens the chooser for a picture or a video, which lands at the caret. */
		onpick: (kind: 'image' | 'video') => void
	} = $props()

	let seen = $state(0)
	const again = () => seen++
	$effect(() => {
		const dom = view.dom
		dom.addEventListener('input', again)
		dom.addEventListener('keyup', again)
		document.addEventListener('selectionchange', again)
		return () => {
			dom.removeEventListener('input', again)
			dom.removeEventListener('keyup', again)
			document.removeEventListener('selectionchange', again)
		}
	})
	const pm = $derived((void revision, void seen, view.state))

	const LISTS: (BlockKind | null)[] = ['bullet', 'ordered', 'todo', 'toggle']

	const tools = $derived.by((): KeyboardTool[] => {
		const kind = caretKind(pm)
		const can = (name: string) => hasCommand(pm, name) && runCommand(view, name, true)
		// Where the block sits: in a list these come first, since that's what a list row is moved by.
		const place: KeyboardTool[] = [{ id: 'outdent', label: 'Outdent' }, { id: 'indent', label: 'Indent' }]
		if (hasCommand(pm, 'blocks.up')) place.push({ id: 'up', label: 'Move up' }, { id: 'down', label: 'Move down' })
		const format: KeyboardTool[] = []
		for (const mark of TOOLBAR_MARKS) if (pm.schema.marks[mark.name]) format.push({ id: mark.name, label: mark.label, pressed: markActive(pm, mark.name) })
		format.push({ id: 'link', label: 'Link', disabled: !canLink() })
		const inList = LISTS.includes(kind)
		const out: KeyboardTool[] = inList ? [...place] : []
		out.push({ id: 'add', label: 'Add block', grid: blockItems(pm).map((b) => ({ id: `block:${b.id}`, label: b.label, group: b.group, icon: b.icon })) }, { id: 'format', label: 'Format', pressed: format.some((t) => t.pressed), layer: format })
		if (pm.schema.nodes.image) out.push({ id: 'image', label: 'Image' })
		if (pm.schema.nodes.mention) out.push({ id: 'mention', label: 'Mention' })
		if (!inList) out.push(...place)
		if (hasCommand(pm, 'blocks.select')) out.push({ id: 'delete', label: 'Delete' })
		if (hasCommand(pm, 'blocks.menu')) out.push({ id: 'more', label: 'More', card: blockCard(pm) })
		out.push({ id: 'undo', label: 'Undo', disabled: !can('history.undo') }, { id: 'redo', label: 'Redo', disabled: !can('history.redo') }, { id: 'done', label: 'Done' })
		return out
	})

	function run(id: string) {
		if (id.startsWith('turn:')) turnInto(view, id.slice(5) as BlockKind)
		// A row of More's card, where the host draws the block's actions itself.
		else if (id.startsWith('card:')) runBlockCard(view, id)
		else if (id.startsWith('block:')) {
			const item = blockItems(view.state).find((b) => b.id === id.slice(6))
			const wants = item ? insertBlock(view, item) : null
			if (wants) onpick(wants)
		} else if (id === 'image') onpick('image')
		else if (id === 'add') typeTrigger(view, '/')
		else if (id === 'mention') typeTrigger(view, '@')
		else if (id === 'link') onlink()
		else if (id === 'indent') pressKey(view, 'Tab')
		else if (id === 'outdent') pressKey(view, 'Tab', true)
		else if (id === 'up') runCommand(view, 'blocks.up')
		else if (id === 'down') runCommand(view, 'blocks.down')
		else if (id === 'delete') runCommand(view, 'blocks.select') && pressKey(view, 'Backspace')
		// The block's own menu: Turn into, Color, Duplicate, Delete and the rest.
		else if (id === 'more') runCommand(view, 'blocks.menu')
		else if (id === 'undo') runCommand(view, 'history.undo')
		else if (id === 'redo') runCommand(view, 'history.redo')
		else if (id === 'done') (view.dom as HTMLElement).blur()
		else if (TOOLBAR_MARKS.some((m) => m.name === id)) toggleMark(view, id as (typeof TOOLBAR_MARKS)[number]['name'])
		again()
	}

	$effect(() => host.show(tools, run))
	$effect(() => () => host.hide())
</script>
