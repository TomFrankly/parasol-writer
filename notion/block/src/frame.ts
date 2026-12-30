/**
 * What Notion's frame doesn't let a page do, done another way: links open through Notion, a form is
 * sent by its own code (the frame stops it before that), and a download says why nothing came.
 */
const web = (href: string) => /^(https?|mailto):/i.test(href)

export function insideNotion(open: (url: string) => Promise<unknown>, tell: (message: string) => void): void {
	const go = (url: string): void => void open(url).catch((e: Error & { code?: string }) => {
		// Notion asks first, and Cancel was the answer.
		if (e.code !== 'user_decline') tell(`The link couldn’t be opened. ${e.message}`)
	})
	window.open = (url) => {
		const href = String(url ?? '')
		if (web(href)) go(href)
		return null
	}
	// Last in line, so whatever Writer does with a click comes first.
	window.addEventListener('click', (e) => {
		if (e.defaultPrevented || !(e.target instanceof Element)) return
		const link = e.target.closest<HTMLAnchorElement>('a[href]')
		if (link?.hasAttribute('download')) {
			e.preventDefault()
			tell('Notion doesn’t let a block download files.')
		} else if (link && web(link.href) && new URL(link.href).origin !== location.origin) {
			e.preventDefault()
			go(link.href)
		}
		const button = e.target.closest<HTMLButtonElement>('button, input[type=submit]')
		if (button?.type === 'submit' && button.form && !button.disabled) {
			e.preventDefault()
			submit(button.form, button)
		}
	})
	// A form with a button gets a click on it from the browser; one with none, nothing.
	window.addEventListener('keydown', (e) => {
		if (e.key !== 'Enter' || e.isComposing || e.defaultPrevented || !(e.target instanceof HTMLInputElement)) return
		const { form } = e.target
		if (!form || form.querySelector('button:not([type]), [type=submit]')) return
		e.preventDefault()
		submit(form)
	})
}
function submit(form: HTMLFormElement, submitter?: HTMLElement) {
	if (form.noValidate || form.reportValidity()) form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter }))
}
