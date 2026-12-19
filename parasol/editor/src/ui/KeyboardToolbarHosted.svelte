<!--
  @component
  The keyboard toolbar when a host outside the page draws it (`setKeyboardToolbarHost`,
  touch-dock.svelte.ts): a native shell's bar on the keyboard. It draws nothing. It tells the host
  which tools there are and which are pressed or off, and runs the one the host says was pressed,
  with the same commands as KeyboardToolbar.svelte. Turn into is a tool with a menu of block kinds.
-->
<script lang="ts">
	import type { EditorView } from 'prosemirror-view'
	import type { BlockKind } from '../extensions/block-commands'
	import { caretKind, hasCommand, markActive, pressKey, runCommand, toggleMark, TOOLBAR_MARKS, turnInto, turnKinds, typeTrigger } from './keyboard-toolbar'
	import type { KeyboardTool, KeyboardToolbarHost } from './touch-dock.svelte'

	let {
		view,
		revision = 0,
		host,
		onlink,
		canLink,
	}: {
		view: EditorView
		revision?: number
		host: KeyboardToolbarHost
		onlink: () => void
		canLink: () => boolean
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

	const tools = $derived.by((): KeyboardTool[] => {
		const kind = caretKind(pm)
		const can = (name: string) => hasCommand(pm, name) && runCommand(view, name, true)
		const out: KeyboardTool[] = [
			{ id: 'add', label: 'Add block' },
			{ id: 'turn', label: 'Turn into', disabled: !kind, menu: turnKinds(pm).map((k) => ({ id: `turn:${k.id}`, label: k.label, pressed: k.id === kind })) },
		]
		for (const mark of TOOLBAR_MARKS) if (pm.schema.marks[mark.name]) out.push({ id: mark.name, label: mark.label, pressed: markActive(pm, mark.name) })
		out.push({ id: 'link', label: 'Link', disabled: !canLink() })
		if (pm.schema.nodes.mention) out.push({ id: 'mention', label: 'Mention' })
		out.push({ id: 'indent', label: 'Indent' }, { id: 'outdent', label: 'Outdent' })
		if (hasCommand(pm, 'blocks.up')) out.push({ id: 'up', label: 'Move up' }, { id: 'down', label: 'Move down' })
		out.push({ id: 'undo', label: 'Undo', disabled: !can('history.undo') }, { id: 'redo', label: 'Redo', disabled: !can('history.redo') }, { id: 'done', label: 'Done' })
		return out
	})

	function run(id: string) {
		if (id.startsWith('turn:')) turnInto(view, id.slice(5) as BlockKind)
		else if (id === 'add') typeTrigger(view, '/')
		else if (id === 'mention') typeTrigger(view, '@')
		else if (id === 'link') onlink()
		else if (id === 'indent') pressKey(view, 'Tab')
		else if (id === 'outdent') pressKey(view, 'Tab', true)
		else if (id === 'up') runCommand(view, 'blocks.up')
		else if (id === 'down') runCommand(view, 'blocks.down')
		else if (id === 'undo') runCommand(view, 'history.undo')
		else if (id === 'redo') runCommand(view, 'history.redo')
		else if (id === 'done') (view.dom as HTMLElement).blur()
		else if (TOOLBAR_MARKS.some((m) => m.name === id)) toggleMark(view, id as (typeof TOOLBAR_MARKS)[number]['name'])
		again()
	}

	$effect(() => host.show(tools, run))
	$effect(() => () => host.hide())
</script>
