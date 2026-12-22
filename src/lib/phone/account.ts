/**
 * The phone app's sign-in to a private copy of Writer (docs/private-copy.md). iOS does all of it and
 * keeps the tokens (ios/App/App/Account.swift); the page only hears who is signed in, and where.
 */
export type Account = { address: string; email: string }
type AccountPlugin = {
	status(): Promise<Partial<Account>>
	signIn(options: { address: string }): Promise<Partial<Account>>
	signOut(): Promise<void>
	check(): Promise<{ email: string }>
}

let plugin: Promise<{ account: AccountPlugin }> | null = null
// In an object: a promise that gave the plugin itself would ask it for `then`.
const shell = (): Promise<{ account: AccountPlugin }> => (plugin ??= import('@capacitor/core').then(({ registerPlugin }) => ({ account: registerPlugin<AccountPlugin>('Account') })))
const whole = (a: Partial<Account>): Account | null => (a.address && a.email ? { address: a.address, email: a.email } : null)

export const accountStatus = async () => whole(await (await shell()).account.status())
/** Opens the sign-in page over the app. Null when it was put away. */
export const signIn = async (address: string) => whole(await (await shell()).account.signIn({ address }))
export const signOut = async () => (await shell()).account.signOut()
/** Throws with what went wrong when a request or a live connection doesn't get through. */
export async function checkConnection(): Promise<void> {
	await (await shell()).account.check()
}
