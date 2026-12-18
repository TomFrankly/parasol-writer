<!--
  A page's title, typed in place: the unboxed field PageShell draws at the top of every page, for
  a page of the app's own (a message's Subject over its body, a form's name). The page's biggest
  text, in the page's font (`--parasol-editor-font`), growing with its lines, with no box, no
  resize handle and no scroll of its own. Its caret shows focus, as in the editor under it.

  The keys into the text under it are TitleFlow's (@parasolui/editor/title-flow), as Notion has
  them: Enter starts the text's first paragraph with what's after the caret, ↓ on its last line and
  Tab go into the text, ↑ and Backspace there come back, Escape leaves the field, and a paste of
  several lines comes in as one. It uses the TitleFlow a page above it set (PageShell's, or the
  app's own `setTitleFlow(new TitleFlow())` over a PageEditor), so the first PageEditor under that
  page is its text:

    setTitleFlow(new TitleFlow())
    <PageTitleField bind:value={subject} placeholder="Subject" label="Subject" />
    <PageEditor … />

  `variant="subtitle"` is a muted line under a title (a page's summary, a message's preheader):
  one line, Enter never breaks it, Escape leaves it, a paste of several lines comes in as one; it
  never takes the page's keys. It's a Heading 3's size on one line; `size="body"` makes it the
  text's size, wrapping onto as many lines as it needs (still one line of text: Enter never breaks it):

    <PageTitleField bind:value={preheader} variant="subtitle" size="body" label="Preview text" />
-->
<script lang="ts">
	import { TitleFlow, getTitleFlow } from '@parasolui/editor/title-flow'

	let {
		value = $bindable(''),
		el = $bindable(),
		variant = 'title',
		size = 'h1',
		placeholder = variant === 'subtitle' ? '' : 'Untitled',
		label = variant === 'subtitle' ? 'Subtitle' : 'Title',
		readonly = false,
		flow,
		oninput,
		onblur,
		onkeydown,
		class: className,
		'data-testid': testid,
	}: {
		/** The text. Bindable. */
		value?: string
		/** The field element, once drawn. Bindable. */
		el?: HTMLTextAreaElement
		/** `title`: the page's heading, its biggest text. `subtitle`: a muted line under it. Default: 'title'. */
		variant?: 'title' | 'subtitle'
		/** A title's size: `h1`, a Heading 1's (a page beside a view), or `page`, a step over it (a whole page). A subtitle's: a Heading 3's on one line, unless `body`, the text's size, wrapping (a message's preview text). Default: 'h1'. */
		size?: 'h1' | 'page' | 'body'
		/** What it shows while empty. Default: 'Untitled' for a title, none for a subtitle. */
		placeholder?: string
		/** Its accessible name. Default: 'Title' or 'Subtitle'. */
		label?: string
		/** Read and select only. */
		readonly?: boolean
		/** The keys into the text under it. Default: the TitleFlow a page above set (getTitleFlow); a subtitle never takes one. */
		flow?: TitleFlow
		/** Each change as it's typed. */
		oninput?: (e: Event & { currentTarget: HTMLTextAreaElement }) => void
		/** It lost focus. */
		onblur?: () => void
		/** Runs before the field's own keys; call preventDefault to keep a key. */
		onkeydown?: (e: KeyboardEvent) => void
		/** Classes on the field. */
		class?: string
		/** The field's data-testid. */
		'data-testid'?: string
	} = $props()

	// A subtitle's keys: one line, Escape, a pasted line, and nothing to go down into.
	const keys = $derived(variant === 'subtitle' ? new TitleFlow() : (flow ?? getTitleFlow() ?? new TitleFlow()))
	// The page's flow knows its title field, so ↑ from the text comes back to it.
	$effect(() => {
		if (variant === 'title' && el) keys.field = el
	})
</script>

<textarea
	data-focus-park
	bind:this={el}
	bind:value
	class={['parasol-page-title-field', className]}
	data-variant={variant}
	data-size={size}
	rows="1"
	{placeholder}
	aria-label={label}
	{readonly}
	{oninput}
	{onblur}
	onkeydown={(e) => (onkeydown?.(e), keys.keydown(e))}
	onpaste={(e) => keys.paste(e)}
	data-testid={testid}
></textarea>

<style>
	.parasol-page-title-field {
		field-sizing: content;
		width: 100%;
		margin: 0;
		padding: 0;
		resize: none;
		/* It grows with its lines (field-sizing), so it never scrolls inside. */
		overflow: hidden;
		/* A long unbroken title (a file name, a slug) wraps rather than running out of the page. */
		overflow-wrap: anywhere;
		border: 0;
		background: transparent;
		/* A page's title is its biggest text: a Heading 1 beside the view, a step over it as a whole
		   page (30, then 32: a Heading 1 under it reads smaller without being dwarfed, as on Notion’s page). */
		font-size: var(--parasol-type-page-h1);
		/* The page's font (writingSetting.text.font); unset, the app's. */
		font-family: var(--parasol-editor-font);
		font-weight: 700;
		line-height: var(--parasol-leading-page-heading);
		color: var(--foreground);
	}
	.parasol-page-title-field[data-size='page'] {
		font-size: var(--parasol-type-page-title);
	}
	/* A muted line under the title: a Heading 3's size, the body's weight. */
	.parasol-page-title-field[data-variant='subtitle'] {
		font-size: var(--parasol-type-page-h3);
		font-weight: 400;
		color: var(--muted-foreground);
		white-space: nowrap;
		overflow-wrap: normal;
	}
	/* A subtitle at the text's size, wrapping like the text under it (a message's preview text). */
	.parasol-page-title-field[data-variant='subtitle'][data-size='body'] {
		font-size: var(--parasol-type-page-body);
		line-height: var(--parasol-leading-page-body);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.parasol-page-title-field::placeholder {
		color: var(--color-parasol-placeholder);
	}
</style>
