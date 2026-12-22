/** Asks for the connection's token, over whatever is on the page: a block can't reload itself in Notion. */
import { mount, unmount } from 'svelte'
import { token } from './bodies'

let now = token.get()
/** The token in use. Kept apart from storage, which a frame may not have. */
export const tokenNow = (): string => now

/** `cancel` leaves the one there is. */
export async function askToken(cancel = false): Promise<void> {
	const { default: Connect } = await import('./Connect.svelte')
	const app = document.getElementById('app')!
	app.inert = true
	await new Promise<void>((done) => {
		const close = () => {
			void unmount(form)
			app.inert = false
			done()
		}
		const form = mount(Connect, {
			target: document.getElementById('connect')!,
			props: {
				onconnect: (value: string) => {
					now = value
					token.set(value)
					close()
				},
				oncancel: cancel ? close : undefined,
			},
		})
	})
}
