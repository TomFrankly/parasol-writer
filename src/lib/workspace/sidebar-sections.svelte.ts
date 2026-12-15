/** Which of the sidebar's sections (Folders, Tags) are folded away, kept across visits. */
import { APP_KEY } from '../../theme-options'

export type SidebarSections = { folders: boolean; tags: boolean }
const KEY = `${APP_KEY}:sidebar-sections`

function load(): SidebarSections {
	try {
		return { folders: true, tags: true, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<SidebarSections>) }
	} catch {
		return { folders: true, tags: true }
	}
}

export const sections = $state({ current: load() })

export function setSection(name: keyof SidebarSections, open: boolean) {
	sections.current = { ...sections.current, [name]: open }
	try {
		localStorage.setItem(KEY, JSON.stringify(sections.current))
	} catch {
		// Private mode: it lasts the session.
	}
}
