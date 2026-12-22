import { shortDate } from '../dates'
import type { Revision } from './revisions'

/** When a version was taken: "9:30 AM" today, else "Dec 15, 9:30 AM" (shortDate's day, with the time). */
export function versionTime(at: number): string {
	const time = new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
	return new Date(at).toDateString() === new Date().toDateString() ? time : `${shortDate(at)}, ${time}`
}
/** A version's name: a named snapshot's name and its time, else its time. */
export const versionName = (v: Pick<Revision, 'at' | 'label'>) => (v.label ? `${v.label} · ${versionTime(v.at)}` : versionTime(v.at))
