<!--
  What a placeholder (PageWait, PanelWait, SettingsWait) shows when the code it waits for didn't
  load: says so, with Try again, which fetches it anew (@parasolui/ui/lazy). When trying again can't help
  (the app was updated and its files are gone), it says so and the button reloads the page, once
  what the app gave `beforeReload` has saved. If that fails the page stays, and it says that. Try again stays focusable while it fetches (aria-disabled, not disabled, which would drop
  the focus), so a failure again leaves the focus on it. Focus on Try again moves into what loaded
  in its place, so the keys stay where they were, or, with nothing to take it there, onto the
  nearest focusable thing that held it (a card).
  It is an alert, unless `quiet`: where many show the same failure (each card's preview), one
  announcement says it for all of them.
-->
<script lang="ts">
	import { Button } from '@parasolui/ui/button'
	import { tick } from 'svelte'
	import { reloadPage, reloadSays, type Lazy } from '@parasolui/ui/lazy'

	let { code, what, quiet = false }: { code: Lazy<unknown>; what: string; quiet?: boolean } = $props()
	let root = $state<HTMLElement>()
	/** The app's save before the reload failed, so the page stayed. */
	let unsaved = $state(false)
	const reload = async (): Promise<void> => void (unsaved = !(await reloadPage()))

	/** What can take the focus in what loaded (its first control). */
	const TABBABLE = 'button:enabled, input:enabled, [href], [tabindex="0"]'

	function retry(): void {
		if (code.loading) return
		const had = !!root?.contains(document.activeElement)
		// This and each of its parents, with what's before each: once the code is in, what took the
		// place of the outermost one gone (the panel, the page) is right after that.
		const chain: { el: Element; before: Element | null }[] = []
		for (let at: Element | null | undefined = root; at; at = at.parentElement) chain.push({ el: at, before: at.previousElementSibling })
		code.load().then(
			async () => {
				await tick()
				const at = document.activeElement
				if (!had || (at && at !== document.body && at.isConnected)) return
				const kept = chain.findIndex((c) => c.el.isConnected)
				if (kept < 1) return
				const { before } = chain[kept - 1]
				const host = chain[kept].el
				const took = before?.isConnected ? before.nextElementSibling : host.firstElementChild
				const into = (took && (took.matches(TABBABLE) ? took : took.querySelector(TABBABLE))) ?? chain.slice(kept).find((c) => c.el.matches('[tabindex]'))?.el
				if (into instanceof HTMLElement) into.focus()
			},
			() => {},
		)
	}
</script>

<div class="dv-load-failed" role={quiet ? undefined : 'alert'} data-testid="load-failed" bind:this={root}>
	<p>{#if unsaved}Couldn’t save your changes. The page reloads once they’re saved.{:else}{what} didn't load.{#if code.reload} {reloadSays()}{/if}{/if}</p>
	{#if code.reload}
		<Button variant="outline" size="sm" onclick={reload} data-testid="load-reload">{unsaved ? 'Retry' : 'Reload'}</Button>
	{:else}
		<Button variant="outline" size="sm" class="aria-disabled:opacity-50" onclick={retry} aria-disabled={code.loading || undefined} data-testid="load-retry">Try again</Button>
	{/if}
</div>

<style>
	.dv-load-failed {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--parasol-space-2);
		padding: var(--parasol-space-3);
		color: var(--muted-foreground);
		font-size: var(--parasol-type-caption);
		line-height: var(--parasol-leading-caption);
	}
</style>
