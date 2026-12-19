<!--
  Settings › Sources: where the workspace's icon picker and picture pickers (covers, Paper
  Backgrounds) look. Lucide, Emoji and Wikimedia Commons are always there; the rest are switches,
  and sets of your own are a name and a link to a list of pictures (lib/sources/custom-set).
-->
<script lang="ts">
	import { SettingRow } from '@parasolui/ui/desktop'
	import { Input } from '@parasolui/ui/input'
	import { Button } from '@parasolui/ui/button'
	import { Switch } from '@parasolui/ui/switch'
	import { ParasolIcon } from '@parasolui/ui/icon'
	import * as Select from '@parasolui/ui/select'
	import { shellTooltip } from '@parasolui/ui/desktop'
	import { sourceSettings, sourcesOf, workspacesWithSources, newSetId } from '../lib/sources/settings.svelte'
	import { setLink, type CustomSet } from '../lib/sources/custom-set'
	import { localIconSources, localPictureSources } from '../lib/sources/local'
	import { refreshSources } from '../picture-sources'
	import { toaster } from '../toaster'

	type Kind = 'icons' | 'pictures'
	const s = $derived(sourceSettings.current)
	let draft = $state<Record<Kind, { name: string; url: string }>>({ icons: { name: '', url: '' }, pictures: { name: '', url: '' } })
	const others = $derived(workspacesWithSources())
	let from = $state('')

	/** Saves a change and gives the pickers the new list. */
	function change(fn: () => void) {
		fn()
		refreshSources()
	}
	function add(kind: Kind) {
		const name = draft[kind].name.trim()
		const link = setLink(draft[kind].url)
		if (!name) return toaster.error('Give the set a name.')
		if (!link) return toaster.error('The link must be a web address starting with https://.')
		change(() => sourceSettings.current[kind].sets.push({ id: newSetId(), name, url: link.href }))
		draft[kind] = { name: '', url: '' }
	}
	const remove = (kind: Kind, id: string) => change(() => (sourceSettings.current[kind].sets = sourceSettings.current[kind].sets.filter((x) => x.id !== id)))
	function copy() {
		const got = sourcesOf(from)
		if (!got) return
		change(() => (sourceSettings.current = got))
		toaster.success('Sources copied.')
		from = ''
	}
	const host = (set: CustomSet) => setLink(set.url)?.host ?? set.url
</script>

{#snippet sets(kind: Kind, noun: string)}
	{#each s[kind].sets as set (set.id)}
		<SettingRow label={set.name} description={host(set)}>
			<div class="pw-source-set" data-testid="source-set">
				{#if kind === 'icons'}
					<label class="pw-source-pixel">
						Pixel art
						<Switch checked={!!set.pixelArt} onCheckedChange={(on) => change(() => (set.pixelArt = on || undefined))} aria-label="{set.name}: pixel art" data-testid="source-set-pixel" />
					</label>
				{/if}
				<Button variant="ghost" size="icon-sm" aria-label="Remove {set.name}" onclick={() => remove(kind, set.id)} data-testid="source-set-remove" {@attach shellTooltip('Remove')}><ParasolIcon name="lucide:trash-2" /></Button>
			</div>
		</SettingRow>
	{/each}
	<SettingRow label="Add {noun} Set" description="A name and a link to a JSON list of images.">
		<form
			class="pw-source-add"
			onsubmit={(e) => {
				e.preventDefault()
				add(kind)
			}}
		>
			<Input class="w-28" placeholder="Name" aria-label="Set name" bind:value={draft[kind].name} data-testid="source-add-name-{kind}" />
			<Input class="w-48" type="url" placeholder="https://…" aria-label="Link to the set’s list" bind:value={draft[kind].url} data-testid="source-add-url-{kind}" />
			<Button type="submit" variant="outline" size="sm" data-testid="source-add-{kind}">Add</Button>
		</form>
	</SettingRow>
{/snippet}

<section class="pw-settings-section" aria-labelledby="pw-settings-icon-sources">
	<h2 class="pw-settings-heading" id="pw-settings-icon-sources">Icons</h2>
	<SettingRow label="Tabler" description="Tabler’s outline icons, beside Lucide and Emoji. Loaded from Iconify, so it needs a connection.">
		<Switch checked={s.icons.tabler} onCheckedChange={(on) => change(() => (sourceSettings.current.icons.tabler = on))} aria-label="Tabler" data-testid="source-tabler" />
	</SettingRow>
	<SettingRow label="Iconify" description="Search over 200,000 icons from every set at Iconify. Needs a connection.">
		<Switch checked={s.icons.iconify} onCheckedChange={(on) => change(() => (sourceSettings.current.icons.iconify = on))} aria-label="Iconify" data-testid="source-iconify" />
	</SettingRow>
	{@render sets('icons', 'Icon')}
	{#each localIconSources as l (l.id)}
		<SettingRow label={l.name} description="From this build’s own sources."><span class="pw-source-note">Always on</span></SettingRow>
	{/each}
</section>

<section class="pw-settings-section pw-settings-after" aria-labelledby="pw-settings-picture-sources">
	<h2 class="pw-settings-heading" id="pw-settings-picture-sources">Images</h2>
	<SettingRow label="Cleveland Museum of Art" description="Open-access artworks for covers and Paper Backgrounds, beside Wikimedia Commons.">
		<Switch checked={s.pictures.cleveland} onCheckedChange={(on) => change(() => (sourceSettings.current.pictures.cleveland = on))} aria-label="Cleveland Museum of Art" data-testid="source-cleveland" />
	</SettingRow>
	{@render sets('pictures', 'Image')}
	{#each localPictureSources as l (l.id)}
		<SettingRow label={l.name} description="From this build’s own sources."><span class="pw-source-note">Always on</span></SettingRow>
	{/each}
</section>

{#if others.length}
	<section class="pw-settings-section pw-settings-after" aria-labelledby="pw-settings-copy-sources">
		<h2 class="pw-settings-heading" id="pw-settings-copy-sources">Other Workspaces</h2>
		<SettingRow label="Copy Sources" description="Sources are set for each workspace. This replaces this workspace’s with another’s.">
			<div class="pw-source-add">
				<Select.Root type="single" bind:value={from}>
					<Select.Trigger class="w-40" aria-label="Workspace to copy from" data-testid="source-copy-from">{others.find((w) => w.id === from)?.name ?? 'Choose…'}</Select.Trigger>
					<Select.Content>
						{#each others as w (w.id)}<Select.Item value={w.id} label={w.name} />{/each}
					</Select.Content>
				</Select.Root>
				<Button variant="outline" size="sm" disabled={!from} onclick={copy} data-testid="source-copy">Copy</Button>
			</div>
		</SettingRow>
	</section>
{/if}

<style>
	.pw-source-set,
	.pw-source-add,
	.pw-source-pixel {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-2);
	}
	.pw-source-pixel,
	.pw-source-note {
		font-size: var(--parasol-font-size-sm);
		color: var(--muted-foreground);
	}
</style>
