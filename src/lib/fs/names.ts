/**
 * File names that work on macOS, Windows and Linux, and that sync services accept: no characters
 * Windows forbids, no reserved device names, no trailing dots or spaces, not too long. A taken
 * name gets a number, as Finder's "Untitled 2".
 */
const ILLEGAL = /[<>:"/\\|?*\u0000-\u001f]/g
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i
const MAX = 120

/** A safe file or folder name from what was typed (without its extension). */
export function safeName(typed: string, fallback = 'Untitled'): string {
	let s = typed.replace(ILLEGAL, ' ').replace(/\s+/g, ' ').trim()
	s = s.replace(/[. ]+$/, '').replace(/^\.+/, '')
	if (s.length > MAX) s = s.slice(0, MAX).trim()
	if (!s) s = fallback
	if (RESERVED.test(s)) s = `${s} note`
	return s
}

/** `base` + `ext`, or "base 2" + ext and so on when `taken` says the name is used (case-insensitively). */
export function freeName(base: string, ext: string, taken: (name: string) => boolean): string {
	const used = (n: string) => taken(n.toLowerCase())
	if (!used(`${base}${ext}`)) return `${base}${ext}`
	const m = /^(.*) (\d+)$/.exec(base)
	const stem = m ? m[1] : base
	for (let i = m ? Number(m[2]) + 1 : 2; ; i++) if (!used(`${stem} ${i}${ext}`)) return `${stem} ${i}${ext}`
}
