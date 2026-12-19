/**
 * Sets the pickers' sources from the workspace's settings (./settings.svelte): at the app's start,
 * and again whenever Settings › Sources changes them. A picker opened after that has the new list.
 */
import { emoji, iconifySearch, lucideIcons, recentIcons, setIconSources, tablerIcons, type IconSource } from '@parasolui/ui/icon-value'
import { setSources, type Source } from '@parasolui/sources'
import { cleveland } from '@parasolui/sources/cleveland'
import { customIconSet, customPictureSet, setLink } from './custom-set'
import { localIconSources, localPictureSources } from './local'
import type { SourceSettings } from './settings.svelte'

/** The icon picker's sources, in the rail's order. Lucide is the app's own copy, so it works offline. */
export function iconSourcesFor(s: SourceSettings): IconSource[] {
	return [
		recentIcons,
		lucideIcons(
			() => import('@iconify-json/lucide/icons.json'),
			() => import('@iconify-json/lucide/info.json'),
		),
		...(s.icons.tabler ? [tablerIcons()] : []),
		emoji(),
		...(s.icons.iconify ? [iconifySearch()] : []),
		...s.icons.sets.filter((x) => setLink(x.url)).map(customIconSet),
		...localIconSources,
	]
}

/** The picture pickers' sources: the build's own (`base`: Commons, and Unsplash with a key), then the workspace's. */
export function pictureSourcesFor(s: SourceSettings, base: Source[]): Source[] {
	return [...base, ...(s.pictures.cleveland ? [cleveland] : []), ...s.pictures.sets.filter((x) => setLink(x.url)).map(customPictureSet), ...localPictureSources]
}

export function applySources(s: SourceSettings, base: Source[]) {
	setIconSources(iconSourcesFor(s))
	setSources(pictureSourcesFor(s, base))
}
