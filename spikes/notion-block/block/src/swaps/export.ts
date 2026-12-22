/** Notion's frame allows no downloads: one note is copied as Markdown, and Notion itself exports the rest. */
import { toaster } from '../../../../../src/toaster'
import type { Sent } from '../../../../../src/lib/export/export'
import { outside } from '../connection'
import { deliver as download } from '../../../../../src/lib/export/export'

export * from '../../../../../src/lib/export/export'
export async function deliver(blob: Blob, name: string): Promise<Sent> {
	if (outside) return download(blob, name)
	if (!name.endsWith('.md')) toaster.info('Notion doesn’t let a block download files', { description: 'To export every note, use Export in the menu of the Notes database in Notion.' })
	else {
		try {
			await navigator.clipboard.writeText(await blob.text())
			toaster.success('Copied as Markdown', { description: 'Notion doesn’t let a block download files.' })
		} catch {
			toaster.error('The note couldn’t be copied', { description: 'Notion doesn’t let a block download files, and the browser didn’t allow copying.' })
		}
	}
	return 'cancelled'
}
