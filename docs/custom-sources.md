# Sources of your own

The icon picker (page icons, the workspace's icon) and the picture pickers (covers, Paper Backgrounds) look in *sources*. Settings › Sources sets them for each workspace:

- **Icons:** Lucide and Emoji are always there. Tabler and Iconify (a search of every set at Iconify) are switches.
- **Images:** Wikimedia Commons is always there, and Unsplash when the build has a key (`.env.example`). The Cleveland Museum of Art is a switch.
- **Sets of your own**, for either: a name and a link.

Sources belong to the workspace. A Notes or Block Tree workspace keeps them in its own database, so Download Backup includes them and Restore from Backup brings them back; a Markdown Files workspace keeps them in this browser. Copy Sources brings another workspace's over.

## A set from a link

A set is a JSON file at an `https://` address (or `http://localhost` while you try it), served so a browser may read it from another site (`Access-Control-Allow-Origin: *`; a GitHub gist's raw address does this). It is an array, or `{ "items": [...] }`. Each entry is a picture's address, or an object:

```json
[
	"https://example.com/icons/leaf.png",
	{ "label": "Mountain", "src": "https://example.com/icons/mountain.png", "group": "Nature", "tags": ["hill", "peak"] },
	{ "label": "Harbor", "src": "harbor.jpg", "thumb": "harbor-small.jpg" }
]
```

- `src` (or `url`, `image`): the picture. A relative address is read against the set's own.
- `label` (or `name`, `title`): its name; the file's name without it.
- `group`: a heading in the icon picker. `tags`: other words search finds it by. `thumb`: a small version for a picture set's results.
- Pixel art (an icon set's switch) draws small sprites sharp.

The first 5,000 entries are read. For a set from a link the app keeps only its name and link, and reads the list when the picker opens.

## A set from a file

The button beside Add takes the same JSON as a file. Its list is copied into the workspace, so it needs no hosting, works wherever the workspace goes and is in its backups. Every address in a file must be a full `https://` one.

## A source in code

For anything a list can't do (an API with a key, paging, its own search), write a source and put it in `src/local/`. Git ignores that folder, so it is in your own build and deploys and not in the repo. Each module there may export `iconSources` and `pictureSources`:

```ts
// src/local/my-icons.ts
import type { IconItem, IconSource } from '@parasolui/ui/icon-value'
import { localPages, once, searchNames } from '@parasolui/ui/source-browser'

let all: { name: string; src: string }[] = []

const mine: IconSource = {
	id: 'my-icons',
	name: 'My Icons',
	icon: 'lucide:shapes',
	local: true,
	load: once(async (signal) => {
		all = await (await fetch('https://example.com/icons.json', { signal })).json()
	}),
	search: localPages((query) => {
		const items = searchNames(all, query).map((i): IconItem => ({ value: { type: 'picture', src: i.src, title: i.name }, label: i.name }))
		return items.length ? [{ id: 'my-icons', items }] : []
	}),
}

export const iconSources = [mine]
```

A picture source is a `defineSource({...})` from `@parasolui/sources`; `src/lib/sources/unsplash.ts` is a full one. Sources from `src/local/` are always on, and are listed in Settings › Sources.
