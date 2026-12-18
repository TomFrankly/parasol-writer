import { describe, expect, it } from 'vitest'
import { mover, relinked } from './relink'

const files = ['Plan.md', 'Ideas/Draft.md', 'Ideas/attachments/a b.png', 'Daily/2026-12-17.md', 'Other/Plan notes.md', 'Images/Pasted image.png']

describe('relinked', () => {
	it('follows a renamed note by name, keeping its heading and shown name', () => {
		const text = 'See [[Plan]], [[Plan#Goals]], [[Plan|the plan]] and ![[Plan]]. Not [[Plan notes]].'
		expect(relinked(text, 'Daily/2026-12-17.md', 'Daily/2026-12-17.md', files, mover('Plan.md', 'Roadmap.md'))).toBe(
			'See [[Roadmap]], [[Roadmap#Goals]], [[Roadmap|the plan]] and ![[Roadmap]]. Not [[Plan notes]].',
		)
	})
	it('leaves a note that links nothing that moved alone', () => {
		expect(relinked('[[Draft]] and [x](Ideas/Draft.md)', 'Plan.md', 'Plan.md', files, mover('Other/Plan notes.md', 'Other/P.md'))).toBeNull()
	})
	it('keeps a bare name when a note moves to another folder, and writes a path when the name is taken there', () => {
		expect(relinked('[[Draft]]', 'Plan.md', 'Plan.md', files, mover('Ideas/Draft.md', 'Daily/Draft.md'))).toBeNull()
		const two = [...files, 'Ideas/Old.md']
		// The end of a path still finds it, as in Obsidian.
		expect(relinked('[[Ideas/Old]]', 'Plan.md', 'Plan.md', two, mover('Ideas', 'Archive/Ideas'))).toBeNull()
		expect(relinked('[[Ideas/Old]]', 'Plan.md', 'Plan.md', two, mover('Ideas', 'Notes'))).toBe('[[Notes/Old]]')
		expect(relinked('[[Plan notes]]', 'Plan.md', 'Plan.md', [...files, 'Ideas/Plan notes 2.md'], mover('Other/Plan notes.md', 'Other/Draft.md'))).toBe('[[Other/Draft]]')
	})
	it('follows Markdown links, relative or from the top, encoded as they were', () => {
		const text = '[d](../Ideas/Draft.md) ![p](../Ideas/attachments/a%20b.png "pic") [t](Ideas/Draft.md#Top) [w](https://x.com/Ideas/Draft.md)'
		expect(relinked(text, 'Daily/2026-12-17.md', 'Daily/2026-12-17.md', files, mover('Ideas', 'My Ideas'))).toBe(
			'[d](../My%20Ideas/Draft.md) ![p](../My%20Ideas/attachments/a%20b.png "pic") [t](My%20Ideas/Draft.md#Top) [w](https://x.com/Ideas/Draft.md)',
		)
	})
	it('follows a note that moved: its own relative links still find their files', () => {
		const text = '![](attachments/a%20b.png) [[Pasted image.png]] [up](../Plan.md)'
		expect(relinked(text, 'Ideas/Draft.md', 'Daily/Draft.md', files, mover('Ideas/Draft.md', 'Daily/Draft.md'))).toBe('![](../Ideas/attachments/a%20b.png) [[Pasted image.png]] [up](../Plan.md)')
	})
	it('keeps angle-bracket links in angle brackets', () => {
		expect(relinked('[d](<Ideas/Draft.md>)', 'Plan.md', 'Plan.md', files, mover('Ideas/Draft.md', 'Ideas/Final draft.md'))).toBe('[d](<Ideas/Final draft.md>)')
	})
	it('leaves links in code and broken links alone', () => {
		const text = '`[[Plan]]` and\n\n```\n[[Plan]]\n```\n\n[[Missing]] [x](nowhere.md) [[Plan]]'
		expect(relinked(text, 'Daily/2026-12-17.md', 'Daily/2026-12-17.md', files, mover('Plan.md', 'Roadmap.md'))).toBe(
			'`[[Plan]]` and\n\n```\n[[Plan]]\n```\n\n[[Missing]] [x](nowhere.md) [[Roadmap]]',
		)
	})
	it('follows a renamed picture in an embed', () => {
		expect(relinked('![[Pasted image.png|300]]', 'Daily/2026-12-17.md', 'Daily/2026-12-17.md', files, mover('Images/Pasted image.png', 'Images/Cat.png'))).toBe('![[Cat.png|300]]')
	})
})
