/**
 * Icons between Writer and Notion. Emoji are the same in both. A Lucide icon has no twin among
 * Notion's own, so it's saved as its picture's address at Iconify, which Notion shows as it is; read
 * back, the address says which icon and hue it was, and Writer draws its own copy. Notion's own icons
 * are shown from Notion's picture of them.
 */
import type { Hue } from '@parasolui/tokens/hues'
import { iconOf, type IconValue } from '@parasolui/ui/icon-value'

/** Each hue as a plain color, for the picture Notion shows on light and dark pages alike. */
const COLORS: Record<Hue, string> = {
	red: 'e5484d', orange: 'e8730c', amber: 'd9880b', yellow: 'c9a100', lime: '74a20c', green: '30a46c', teal: '12a594', cyan: '0a9fbf', sky: '2b9fd9',
	blue: '3b82f6', indigo: '5b5bd6', violet: '7c5cdb', purple: '9b51d0', pink: 'd6409f', rose: 'e54666', brown: 'a1704f', slate: '71809a', gray: '868686',
}
/** An icon with no color of its own. */
const NONE = '8c8c8c'
const ICONIFY = 'https://api.iconify.design/'

export function toNotion(icon: IconValue): object {
	if (icon.type === 'emoji') return { type: 'emoji', emoji: icon.emoji }
	if (icon.type === 'icon') return { type: 'external', external: { url: `${ICONIFY}${icon.name.replace(':', '/')}.svg?color=%23${icon.color ? COLORS[icon.color] : NONE}` } }
	if (!icon.src.startsWith('https://')) throw new Error('Notion can only use an image from the web, or one you upload.')
	return { type: 'external', external: { url: icon.src } }
}

type File = { url: string; expiryTime?: string }
export type NotionIconLike =
	| { type: 'emoji'; emoji: string }
	| { type: 'icon'; icon: { name: string; color?: string } }
	| { type: 'custom_emoji'; customEmoji: { url?: string; name?: string } }
	| { type: 'file'; file: File }
	| { type: 'external'; external: { url: string } }

export function fromNotion(icon: NotionIconLike | null | undefined, steady: (file: File) => string): IconValue | null {
	if (!icon) return null
	if (icon.type === 'emoji') return { type: 'emoji', emoji: icon.emoji }
	if (icon.type === 'icon') return { type: 'picture', src: `https://www.notion.so/icons/${icon.icon.name.toLowerCase().replace(/[ _]+/g, '-')}_${icon.icon.color ?? 'gray'}.svg`, title: icon.icon.name }
	if (icon.type === 'custom_emoji') return icon.customEmoji.url ? { type: 'picture', src: icon.customEmoji.url, title: icon.customEmoji.name } : null
	if (icon.type === 'file') return { type: 'picture', src: steady(icon.file) }
	const { url } = icon.external
	const [, set, name, color] = /^https:\/\/api\.iconify\.design\/([a-z0-9-]+)\/([a-z0-9-]+)\.svg\?color=%23([0-9a-f]{6})$/.exec(url) ?? []
	if (!name) return iconOf({ type: 'picture', src: url })
	const hue = (Object.keys(COLORS) as Hue[]).find((h) => COLORS[h] === color)
	return { type: 'icon', name: `${set}:${name}`, ...(hue && { color: hue }) }
}
