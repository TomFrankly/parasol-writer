/** A long note with pictures, a PDF, a table and code: the note the speed runs scroll and open. */

/** A PDF of `pages` pages of text, made by hand (no library): enough for the browser's viewer. */
export function makePdf(pages: number): string {
	const objs: string[] = []
	const kids: number[] = []
	objs.push('<< /Type /Catalog /Pages 2 0 R >>')
	objs.push('') // pages, filled below
	objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
	for (let p = 0; p < pages; p++) {
		const lines = Array.from({ length: 40 }, (_, i) => `BT /F1 11 Tf 60 ${740 - i * 17} Td (Page ${p + 1}, line ${i + 1}: the quick brown fox jumps over the lazy dog.) Tj ET`).join('\n')
		objs.push(`<< /Length ${lines.length} >>\nstream\n${lines}\nendstream`)
		const content = objs.length
		objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${content} 0 R >>`)
		kids.push(objs.length)
	}
	objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`
	let out = '%PDF-1.4\n'
	const offsets: number[] = []
	objs.forEach((o, i) => {
		offsets.push(out.length)
		out += `${i + 1} 0 obj\n${o}\nendobj\n`
	})
	const xref = out.length
	out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
	out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
	return out
}

const para = (i: number) =>
	`Paragraph ${i}. Writing is thinking made visible, and a notes app should stay out of the way while it happens. ` +
	`This sentence is here to make the paragraph long enough to wrap over a few lines, as real notes do, with **bold**, *italic* and a [link](https://example.com) in it.`

/** The long note's Markdown: 6 sections, 4 pictures, the PDF, a table and a code block. */
export function longNote(): string {
	const out: string[] = ['# Long note', '']
	let n = 0
	for (let s = 1; s <= 6; s++) {
		out.push(`## Section ${s}`, '')
		for (let i = 0; i < 8; i++) out.push(para(++n), '')
		if (s <= 4) out.push(`![Picture ${s}](attachments/picture-${s}.png)`, '')
		if (s === 3) out.push('![Report.pdf](attachments/Report.pdf)', '')
		if (s === 2) out.push('| Name | Value |', '| --- | --- |', ...Array.from({ length: 8 }, (_, i) => `| Row ${i} | ${i * 7} |`), '')
		if (s === 5) out.push('```ts', ...Array.from({ length: 20 }, (_, i) => `const value${i} = compute(${i}) // line ${i}`), '```', '')
	}
	return out.join('\n')
}
