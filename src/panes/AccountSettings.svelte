<!--
  Settings › Account, in the phone app: sign in to your own private copy of Writer
  (docs/private-copy.md). The sign-in page is iOS's own sheet; this has the address, who is signed
  in, and a check that the copy can be reached.
-->
<script lang="ts">
	import { SettingRow } from '@parasolui/ui/desktop'
	import { Button } from '@parasolui/ui/button'
	import { Input } from '@parasolui/ui/input'
	import { accountStatus, checkConnection, signIn, signOut, type Account } from '../lib/phone/account'

	let account = $state<Account | null>(null)
	let ready = $state(false)
	let address = $state('')
	let busy = $state<'in' | 'out' | 'check' | null>(null)
	let problem = $state<string | null>(null)
	let works = $state(false)
	const host = $derived(account ? account.address.replace(/^https?:\/\//, '') : '')

	$effect(() => {
		accountStatus()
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
			// The sign-in has ended: back to the button that fixes it, with the address still there.
			if ((e as { code?: string }).code === 'over') {
				address = host
				account = null
			}
		} finally {
			busy = null
		}
	}
	const enter = () => run('in', async () => void (account = (await signIn(address)) ?? account))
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
			<SettingRow label={account.email} description="Signed in to {host}. Notes don’t sync yet.">
				<Button variant="outline" size="sm" disabled={!!busy} onclick={() => void leave()} data-testid="account-sign-out">Sign Out</Button>
			</SettingRow>
			<SettingRow label="Connection" description={works ? 'Requests and live connections both get through.' : 'Checks that this phone can reach your copy.'}>
				<Button variant="outline" size="sm" disabled={!!busy} onclick={() => void check()} data-testid="account-check">{busy === 'check' ? 'Checking…' : works ? 'Check Again' : 'Check'}</Button>
			</SettingRow>
		{:else}
			<form
				class="pw-account-form"
				onsubmit={(e) => {
					e.preventDefault()
					void enter()
				}}
			>
				<SettingRow label="Address" description="Where your own copy of Writer is on Cloudflare. Notes don’t sync yet.">
					<Input bind:value={address} type="text" inputmode="url" autocapitalize="none" autocorrect="off" spellcheck={false} placeholder="notes.example.com" aria-label="Address" data-testid="account-address" />
				</SettingRow>
				<Button type="submit" disabled={!!busy || !address.trim()} data-testid="account-sign-in">{busy === 'in' ? 'Signing In…' : 'Sign In'}</Button>
			</form>
		{/if}
		{#if problem}<p class="pw-account-problem" role="alert">{problem}</p>{/if}
	</section>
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
