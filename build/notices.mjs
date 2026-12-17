// Writes the npm part of THIRD-PARTY-NOTICES.md: every package whose code ends up in the built app,
// with its license and copyright lines, then the full text of each license once. Settings › About
// lists the same packages, from src/lib/about/packages.json, which this writes too.
//
//   npm run notices
//
// What ends up in the app is read from a build's source maps, so a package used only to build or
// test is left out. The fonts, dictionaries and sounds are written by hand above the marked part.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const FILE = 'THIRD-PARTY-NOTICES.md'
const LIST = 'src/lib/about/packages.json'
const START = '<!-- npm packages: written by `npm run notices` -->'
const END = '<!-- end of npm packages -->'
/** Packages that ship no license file, or whose file names no copyright holder: what their projects say. */
const KNOWN = {
	'@iconify-json/lucide': {
		copyright: ['Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.'],
		link: 'https://lucide.dev',
		text: `ISC License

Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`,
	},
	'@internationalized/date': { copyright: ['Copyright 2020 Adobe. All rights reserved.'] },
	dompurify: { copyright: ['Copyright Dr.-Ing. Mario Heiderich, Cure53 and contributors'] },
	'typo-js': {
		copyright: ['Copyright (c) 2011, Christopher Finke'],
		text: `Copyright (c) 2011, Christopher Finke
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

- Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
- Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
- The name of the author may not be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE AUTHOR FINKE BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`,
	},
}
/** Licenses whose text is the same for every package (the copyright line aside): printed once. */
const ONE_TEXT = new Set(['MIT', 'ISC', 'Apache-2.0'])
/** In the app, but not as code a source map lists: the icons' data and Tailwind's CSS. */
const ALSO = ['@iconify-json/lucide', 'tailwindcss', 'tw-animate-css']

const out = mkdtempSync(join(tmpdir(), 'notices-'))
try {
	execFileSync('npx', ['vite', 'build', '--sourcemap', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { stdio: 'inherit' })
	const names = new Set(ALSO)
	const assets = join(out, 'assets')
	for (const f of readdirSync(assets).filter((f) => f.endsWith('.map'))) {
		for (const s of JSON.parse(readFileSync(join(assets, f), 'utf8')).sources) {
			const m = s.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/)
			if (m && !m[1].startsWith('@parasolui/')) names.add(m[1])
		}
	}
	write([...names].sort().map(info))
} finally {
	rmSync(out, { recursive: true, force: true })
}

function info(name) {
	const dir = join('node_modules', name)
	const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
	const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f))
	const text = file ? readFileSync(join(dir, file), 'utf8') : ''
	const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name
	const copyright = [...new Set(text.split('\n').map((l) => l.trim()).filter((l) => /^(\(c\)\s*)?copyright\s*(\(c\)|©|\d)/i.test(l)))]
	const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url
	const link = (pkg.homepage || repo || `https://www.npmjs.com/package/${name}`)
		.replace(/^git\+/, '')
		.replace(/\.git$/, '')
		.replace(/^git:\/\//, 'https://')
		.replace(/^github:/, '')
		.replace(/^([\w.-]+\/[\w.-]+)$/, 'https://github.com/$1')
	// DOMPurify is MPL-2.0 or Apache-2.0: used under Apache-2.0.
	// A package without a license field (svelte-toolbelt) names it in its LICENSE file.
	const license = name === 'dompurify' ? 'Apache-2.0' : pkg.license || (/^\s*MIT License/.test(text) ? 'MIT' : 'See its license')
	return { name, version: pkg.version, license, link, copyright: copyright.length ? copyright : author ? [`By ${author}`] : [], text, ...KNOWN[name] }
}

function write(pkgs) {
	const byLicense = Map.groupBy(pkgs, (p) => p.license)
	let md = `${START}\n\n## npm packages\n\nThese packages are bundled into the app. Each is listed with its license and its copyright notice; the full text of each license follows.\n\n`
	md += '| Package | Version | License | Copyright |\n| --- | --- | --- | --- |\n'
	for (const p of pkgs) md += `| [${p.name}](${p.link}) | ${p.version} | ${p.license} | ${p.copyright.join('<br>').replace(/\|/g, '\\|')} |\n`
	for (const [license, list] of [...byLicense].sort(([a], [b]) => a.localeCompare(b))) {
		md += `\n### ${license}\n\n${list.map((p) => p.name).join(', ')}.\n\n`
		// MIT, ISC and Apache differ between packages only in the copyright line (in the table): one text. Others, each package's own.
		const texts = ONE_TEXT.has(license) ? [list.find((p) => p.text && (license !== 'Apache-2.0' || /^\s*Apache License/.test(p.text)))] : list.filter((p) => p.text)
		for (const p of texts) {
			if (!p) continue
			const body = license === 'MIT' || license === 'ISC' ? p.text.split('\n').filter((l) => !/^\s*copyright\b/i.test(l)).join('\n').trim() : p.text.trim()
			if (texts.length > 1) md += `${p.name}:\n\n`
			md += '```text\n' + body + '\n```\n\n'
		}
	}
	md += END
	const doc = existsSync(FILE) ? readFileSync(FILE, 'utf8') : ''
	const at = doc.indexOf(START)
	const end = doc.indexOf(END)
	const next = at >= 0 && end > at ? doc.slice(0, at) + md + doc.slice(end + END.length) : `${doc.trimEnd()}\n\n${md}\n`
	writeFileSync(FILE, next)
	const list = pkgs.map(({ name, version, license, link, copyright }) => ({ name, version, license, link, copyright: copyright.join(' ') }))
	mkdirSync(dirname(LIST), { recursive: true })
	writeFileSync(LIST, JSON.stringify(list, null, '\t') + '\n')
	console.log(`${FILE}: ${pkgs.length} npm packages`)
}
