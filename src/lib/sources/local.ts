/**
 * Sources of your own, in code: any module in `src/local/` (a folder git ignores, so it's in your
 * build and not in the repo) may export `iconSources` (IconSource[]) and `pictureSources`
 * (Source[]). They're listed after the app's own. docs/custom-sources.md has an example.
 */
import type { IconSource } from '@parasolui/ui/icon-value'
import type { Source } from '@parasolui/sources'

type LocalModule = { iconSources?: IconSource[]; pictureSources?: Source[] }

const modules = Object.values(import.meta.glob<LocalModule>('../../local/*.ts', { eager: true }))

export const localIconSources: IconSource[] = modules.flatMap((m) => (Array.isArray(m.iconSources) ? m.iconSources : []))
export const localPictureSources: Source[] = modules.flatMap((m) => (Array.isArray(m.pictureSources) ? m.pictureSources : []))
