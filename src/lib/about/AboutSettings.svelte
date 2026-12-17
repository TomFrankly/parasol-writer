<!--
  Settings › About: the app, its version and source, and what it's built from (the npm packages,
  fonts, dictionaries, pictures and sounds), as THIRD-PARTY-NOTICES.md lists them.
  packages.json is written by `npm run notices`, with the notices, so the two always agree.
-->
<script lang="ts">
	import { SettingRow } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import { webHref } from '@parasolui/ui/value'
	import { version } from '../../../package.json'
	import packages from './packages.json'

	const REPO = 'https://github.com/TomFrankly/parasol-writer'
	/** A copyright line without its email address (an author's, from the package's license). */
	const plain = (s: string) => s.replace(/\s*<[^>]*@[^>]*>/g, '').replace(/\s*\([^)]*@[^)]*\)/g, '')
	const OTHERS = [
		{ name: 'Parasol UI', what: 'The interface: components, themes and editor', license: 'MIT', link: 'https://github.com/TomFrankly/parasolui' },
		{ name: 'Syntax themes', what: 'Colors from GitHub, One, Dracula, Solarized, Catppuccin, Gruvbox, Tokyo Night and Rosé Pine', license: 'MIT', link: undefined },
		{ name: 'Geist', what: 'Font, by the Geist Project Authors', license: 'OFL-1.1', link: 'https://github.com/vercel/geist-font' },
		{ name: 'IM Fell English', what: 'Font, by Igino Marini', license: 'OFL-1.1', link: 'https://iginomarini.com/fell/' },
		{ name: 'Nebula Sans', what: 'Font, by Nebula, based on Adobe’s Source Sans', license: 'OFL-1.1', link: 'https://nebulasans.com' },
		{ name: 'SCOWL', what: 'English spelling dictionaries, by Kevin Atkinson', license: 'MIT-like', link: 'http://wordlist.aspell.net' },
		{ name: 'Paper Mode paintings', what: '19th-century paintings', license: 'Public domain', link: undefined },
		{ name: 'Writing Timer sounds', what: 'From pdsounds.org, by way of Wikimedia Commons', license: 'Public domain', link: undefined },
	]
</script>

<section class="pw-about-head" aria-labelledby="pw-about-name">
	<span class="pw-about-mark" aria-hidden="true"></span>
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
	<ul class="pw-about-list">
		{#each OTHERS as o (o.name)}
			{@const href = webHref(o.link)}
			<li class="pw-about-item">
				<span class="pw-about-item-name">
					{#if href}<a {href} target="_blank" rel="noopener noreferrer">{o.name}</a>{:else}{o.name}{/if}
				</span>
				<span class="pw-about-item-license">{o.license}</span>
				<span class="pw-about-item-note">{o.what}</span>
			</li>
		{/each}
	</ul>
</section>

<section class="pw-about-section" aria-labelledby="pw-about-packages">
	<h2 class="pw-about-heading" id="pw-about-packages">Open Source Packages ({packages.length})</h2>
	<ul class="pw-about-list" data-testid="about-packages">
		{#each packages as p (p.name)}
			{@const href = webHref(p.link)}
			<li class="pw-about-item">
				<span class="pw-about-item-name">{#if href}<a {href} target="_blank" rel="noopener noreferrer">{p.name}</a>{:else}{p.name}{/if} <span class="pw-about-item-version">{p.version}</span></span>
				<span class="pw-about-item-license">{p.license}</span>
				{#if p.copyright}<span class="pw-about-item-note">{plain(p.copyright)}</span>{/if}
			</li>
		{/each}
	</ul>
</section>

<style>
	.pw-about-head {
		display: flex;
		align-items: center;
		gap: var(--parasol-space-4);
		padding-block-end: var(--parasol-space-4);
	}
	/* The parasol mark, in the theme's text color. */
	.pw-about-mark {
		flex: none;
		width: var(--parasol-space-10);
		height: var(--parasol-space-10);
		background: var(--foreground-strong);
		mask: url('/brand/mark.svg') center / contain no-repeat;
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
	.pw-about-list {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.pw-about-item {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		column-gap: var(--parasol-space-3);
		padding-block: var(--parasol-space-2);
		border-top: 1px solid var(--border-subtle);
		font-size: var(--parasol-type-label);
	}
	.pw-about-item-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--foreground);
		& a {
			color: inherit;
			text-decoration: none;
			&:hover {
				text-decoration: underline;
			}
		}
	}
	.pw-about-item-version,
	.pw-about-item-license {
		color: var(--subtle-foreground);
		font-variant-numeric: tabular-nums;
	}
	.pw-about-item-note {
		grid-column: 1 / -1;
		color: var(--muted-foreground);
		font-size: var(--parasol-type-caption);
	}
</style>
