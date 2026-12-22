<!--
  Settings › Account: who is signed in to your own private copy of Writer (docs/private-copy.md),
  and what syncs with it (SyncSettings). In the phone app you sign in here: the sign-in page is
  iOS's own sheet, and this has the address and a check that the copy can be reached. In a browser
  the private copy has asked for a sign-in before the app opens.
-->
<script lang="ts">
	import { SettingRow } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import { isNativeApp } from '../lib/native'
	import { sync } from '../lib/sync/sync.svelte'
	import SyncSettings from './SyncSettings.svelte'
	import { accountStatus, checkConnection, signIn, signOut, type Account } from '../lib/phone/account'

	let {
		onopen,
	}: {
		/** Switches the window to a workspace here. */
		onopen: (id: string) => void
	} = $props()

	const phone = isNativeApp()
	/** In a browser: this page's own address, and who the private copy says is signed in. */
	const here = async (): Promise<Account> => ({ address: location.origin, email: (await (await sync.reach()).me()).email })
	let account = $state<Account | null>(null)
	let ready = $state(false)
	let address = $state('')
	let busy = $state<'in' | 'out' | 'check' | null>(null)
	let problem = $state<string | null>(null)
	let works = $state(false)
	const host = $derived(account ? account.address.replace(/^https?:\/\//, '') : '')

	$effect(() => {
		void (phone ? accountStatus() : here())
			.then((a) => (account = a))
			.catch((e: Error) => (problem = e.message))
			.finally(() => (ready = true))
	})
	async function run(what: 'in' | 'out' | 'check', go: () => Promise<void>) {
		if (busy) return
		busy = what
		problem = null
		works = false
		try {
			await go()
		} catch (e) {
			problem = (e as Error).message
			if ((e as { code?: string }).code === 'over') ended((e as Error).message)
		} finally {
			busy = null
		}
	}
	/** The sign-in has ended: back to the button that fixes it, with the address still there. In a browser, reloading asks for the sign-in. */
	function ended(message: string) {
		problem = message
		if (!phone) return
		address = host
		account = null
	}
	const enter = () =>
		run('in', async () => {
			account = (await signIn(address)) ?? account
			// It stopped while nobody was signed in.
			if (account) void sync.now()
		})
	const leave = () =>
		run('out', async () => {
			address = host
			await signOut()
			account = null
		})
	const check = () => run('check', async () => { await checkConnection(); works = true })
</script>

{#if ready}
	<section class="pw-settings-section" aria-labelledby="pw-settings-account">
		<h2 class="pw-settings-heading" id="pw-settings-account">Private Copy</h2>
		{#if account}
			<SettingRow label={account.email} description="Signed in to {host}.">
				{#if phone}<Button variant="outline" size="sm" disabled={!!busy} onclick={() => void leave()} data-testid="account-sign-out">Sign Out</Button>{/if}
			</SettingRow>
			{#if phone}<SettingRow label="Connection" description={works ? 'Requests and live connections both get through.' : 'Checks that this phone can reach your copy.'}>
				<Button variant="outline" size="sm" disabled={!!busy} onclick={() => void check()} data-testid="account-check">{busy === 'check' ? 'Checking…' : works ? 'Check Again' : 'Check'}</Button>
			</SettingRow>{/if}
		{:else if phone}
			<form
				class="pw-account-form"
				onsubmit={(e) => {
					e.preventDefault()
					void enter()
				}}
			>
				<SettingRow label="Address" description="Where your own copy of Writer is on Cloudflare. Notes sync through it.">
					<Input bind:value={address} type="text" inputmode="url" autocapitalize="none" autocorrect="off" spellcheck={false} placeholder="notes.example.com" aria-label="Address" data-testid="account-address" />
				</SettingRow>
				<Button type="submit" disabled={!!busy || !address.trim()} data-testid="account-sign-in">{busy === 'in' ? 'Signing In…' : 'Sign In'}</Button>
			</form>
		{/if}
		{#if problem}<p class="pw-account-problem" role="alert">{problem}</p>{/if}
	</section>
	{#if account}<SyncSettings {onopen} onsignedout={ended} />{/if}
{/if}

<style>
	.pw-account-form {
		display: flex;
		flex-direction: column;
		gap: var(--parasol-space-4);
	}
	.pw-account-problem {
		margin: 0;
		padding-block: var(--parasol-space-3);
		font-size: var(--parasol-type-label);
		color: var(--destructive);
		overflow-wrap: anywhere;
	}
</style>
