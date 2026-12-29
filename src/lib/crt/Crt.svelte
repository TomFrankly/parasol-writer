<!--
  The monitor (monitor.ts) on the page inside `host`, for as long as this is mounted. It draws nothing itself.
  CrtMode.svelte loads it the first time the mode is turned on.
-->
<script lang="ts">
	import { mount, unmount, untrack } from 'svelte'
	import { crtApp, crtSettings, nextPhosphor, toggleKeySounds } from './crt-settings.svelte'
	import GlassSettings from './GlassSettings.svelte'
	import { crtMonitor, type CrtMonitor } from './monitor'

	let { host, onoff }: { host: HTMLElement; onoff: () => void } = $props()
	let monitor: CrtMonitor | null = null

	$effect(() => {
		const el = host
		return untrack(() => {
			let page: Element | null = null
			let warm = true
			// A page is drawn anew when another opens in its place, or once its workspace is read: the monitor goes with it.
			const follow = () => {
				if (page?.isConnected) return
				monitor?.dispose()
				monitor = null
				page = el.querySelector('.dv-page')
				if (!page) return
				monitor = crtMonitor(el, crtSettings.current, {
					off: () => onoff(),
					keys: [...crtApp.keys(), { key: 'F8', run: nextPhosphor }, { key: 'F9', run: toggleKeySounds }],
					warm,
					panel: (target, close) => {
						const shown = mount(GlassSettings, { target, props: { close } })
						return () => void unmount(shown)
					},
				})
				warm = false
			}
			const pages = new MutationObserver(follow)
			pages.observe(el, { childList: true, subtree: true })
			follow()
			return () => {
				pages.disconnect()
				monitor?.dispose()
				monitor = null
			}
		})
	})
	// A setting changed: in the settings, on the case or in another tab.
	$effect(() => {
		void $state.snapshot(crtSettings.current)
		untrack(() => monitor?.update())
	})
</script>
