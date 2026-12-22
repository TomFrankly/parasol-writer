import { expect, test } from 'vitest'
import type { IconValue } from '@parasolui/ui/icon-value'
import { fromNotion, toNotion, type NotionIconLike } from './icons.palette'

const back = (icon: IconValue) => fromNotion(toNotion(icon) as NotionIconLike, (f) => f.url)

test('an emoji and a Lucide icon, with or without a color, come back as they were set', () => {
	for (const icon of [{ type: 'emoji', emoji: '🚆' }, { type: 'icon', name: 'lucide:house' }, { type: 'icon', name: 'lucide:house', color: 'teal' }] as IconValue[]) expect(back(icon)).toEqual(icon)
})

test('Notion’s own icon shows its picture', () => {
	expect(fromNotion({ type: 'icon', icon: { name: 'Checkmark square', color: 'blue' } }, (f) => f.url)).toMatchObject({ src: 'https://www.notion.so/icons/checkmark-square_blue.svg' })
})

test('a picture that isn’t on the web is refused', () => {
	expect(() => toNotion({ type: 'picture', src: 'data:image/png;base64,AA' })).toThrow('upload')
})
