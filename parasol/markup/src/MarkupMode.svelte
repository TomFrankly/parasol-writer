<!--
  @component
  Markup mode for an app's dev build: put it once at the app's root. Option-Shift-M (Alt+Shift+M)
  turns it on and off, and Option-Shift-I picks a part straight into a new note; while it's on, a toolbar over the app lets you type over words in place,
  read and change tooltips and labels, try styles and pin notes, then copy it all as one note for
  Claude. Its code loads only when it's first turned on, and it renders nothing in production
  builds unless `enabled` says so.

  ```svelte
  <MarkupMode app="Atlas" />
  ```
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { configureMarkup, followMarkup, markup, pickNote, setMarkup, type MarkupOptions } from './state.svelte';

	let {
		enabled = import.meta.env.DEV,
		shortcut = true,
		...options
	}: MarkupOptions & {
		/** Whether markup mode can run at all. Default: dev builds only (it needs Svelte's dev tags). */
		enabled?: boolean;
		/** Whether Option-Shift-M turns it on and off (and Option-Shift-I picks a part for a note). Turn this off to give the app its own way in. */
		shortcut?: boolean;
	} = $props();

	onMount(() => {
		if (!enabled) return;
		configureMarkup(options);
		// While it's off too: a mark made in another window is here when it's turned on.
		const unfollow = followMarkup();
		const key = (e: KeyboardEvent) => {
			// Option changes `key` on a Mac, so the key is matched by where it sits.
			if (!shortcut || (e.code !== 'KeyM' && e.code !== 'KeyI') || !e.altKey || !e.shiftKey || e.metaKey || e.ctrlKey) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			if (e.code === 'KeyI') pickNote();
			else setMarkup(!markup.on);
		};
		addEventListener('keydown', key, { capture: true });
		return () => {
			unfollow();
			removeEventListener('keydown', key, { capture: true });
		};
	});

	$effect(() => {
		if (!enabled || !markup.on) return;
		let stop: (() => void) | undefined;
		let gone = false;
		void import('./mount').then((m) => {
			if (!gone) stop = m.mountMarkup();
		});
		return () => {
			gone = true;
			stop?.();
		};
	});
</script>
