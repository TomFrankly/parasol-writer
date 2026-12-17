<!--
  Settings › About: the app, its version and source, and what it's built from (the npm packages,
  fonts, dictionaries, pictures and sounds), as THIRD-PARTY-NOTICES.md lists them.
  packages.json is written by `npm run notices`, with the notices, so the two always agree.
-->
<script lang="ts">
	import { SettingRow } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import { MemorySource, ViewHost } from '@parasolui/views'
	import { makeView, type Field } from '@parasolui/views/core'
	import { version } from '../../../package.json'
	import { CREDITS, CREDIT_TYPES } from './credits'

	const REPO = 'https://github.com/TomFrankly/parasol-writer'
	const HUES = { packages: 'blue', themes: 'purple', fonts: 'orange', media: 'green' } as const
	const fields: Field[] = [
		{ id: 'name', name: 'Name', type: 'text', primary: true },
		{ id: 'type', name: 'Type', type: 'choice', options: CREDIT_TYPES.map((t) => ({ id: t.id, label: t.label, hue: HUES[t.id] })) },
		{ id: 'what', name: 'About', type: 'text' },
		{ id: 'version', name: 'Version', type: 'text' },
		{ id: 'license', name: 'License', type: 'text' },
		{ id: 'link', name: 'Link', type: 'url' },
	]
	const source = new MemorySource(
		fields,
		CREDITS.map((c, i) => ({ id: `c${i}`, values: { name: c.name, type: c.type, what: c.what, version: c.version ?? '', license: c.license, link: c.link ?? '' } })),
	)
	// Grouped by type, so each row needn't say its own.
	const view = $state(makeView(fields, { name: 'Built With', kind: 'list', group: { field: 'type', collapsed: [], hideEmpty: true }, fields: fields.map((f) => ({ id: f.id, hidden: f.id === 'type' || undefined })) }))
</script>

<section class="pw-about-head" aria-labelledby="pw-about-name">
	<!-- img-ok: the app's own icon, a fixed SVG from public/brand: no loading or failed state to show. -->
	<img class="pw-about-mark" src="/brand/logo.svg" alt="" />
	<div>
		<h2 class="pw-about-name" id="pw-about-name">Parasol Writer</h2>
		<p class="pw-about-line">Version {version}. Markdown notes, kept as plain files.</p>
	</div>
</section>

<section class="pw-about-section" aria-labelledby="pw-about-source">
	<h2 class="pw-about-heading" id="pw-about-source">Source</h2>
	<SettingRow label="Source code" description="Parasol Writer is open source, under the MIT License. Copyright © 2026 Thomas Frank.">
		<Button variant="outline" size="sm" href={REPO} target="_blank" rel="noopener noreferrer" data-testid="about-github">View on GitHub</Button>
	</SettingRow>
	<SettingRow label="Third-party notices" description="Every license and copyright notice, in full.">
		<Button variant="outline" size="sm" href="{REPO}/blob/main/THIRD-PARTY-NOTICES.md" target="_blank" rel="noopener noreferrer">View Notices</Button>
	</SettingRow>
</section>

<section class="pw-about-section" aria-labelledby="pw-about-made">
	<h2 class="pw-about-heading" id="pw-about-made">Built With</h2>
	<p class="pw-about-line">The packages whose code is in the app, its themes and fonts, and its images and sounds. Each keeps its own license.</p>
	<div class="pw-about-credits" data-testid="about-credits">
		<ViewHost {source} {view} readOnly open={false} viewSettings={false} toolbar="compact" tabs={false} searchPlaceholder="Find" strayKeys={false} paneId="" />
	</div>
</section>

<style>
	.pw-about-head {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-4);
		padding-block-end: var(--parasol-space-4);
	}
	/* Writer's keycap, as the app's icon draws it. */
	.pw-about-mark {
		flex: none;
		width: var(--parasol-space-12);
		height: var(--parasol-space-12);
	}
	.pw-about-name {
		margin: 0;
		font-size: var(--parasol-type-title);
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--foreground-strong);
	}
	.pw-about-line {
		margin: 0;
		font-size: var(--parasol-type-label);
		color: var(--muted-foreground);
	}
	.pw-about-section {
		display: flex;
		flex-direction: column;
		margin-top: var(--parasol-space-6);
	}
	.pw-about-heading {
		margin: 0 0 var(--parasol-space-2);
		font-size: var(--parasol-type-caption);
		font-weight: var(--parasol-font-weight-semibold);
		color: var(--subtle-foreground);
	}
	.pw-about-credits {
		margin-top: var(--parasol-space-3);
	}
	/* The list grows to its rows here, so Settings' page scrolls it. The kit's list stops the wheel
	   at its ends (overscroll-behavior: none) even when it has nothing to scroll, so a wheel over a
	   row scrolled nothing. Kit item 94. */
	.pw-about-credits :global(.dv-list) {
		overscroll-behavior: auto;
	}
</style>
