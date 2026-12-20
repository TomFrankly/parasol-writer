/**
 * Which automatic backups to keep as they age: all of the last hour, then one an hour for a day,
 * one a day for 30 days, one a week for a year, and one a year after that. The newest backup and
 * every manual one (Back Up Now) are always kept.
 *
 * The buckets are the calendar's (this hour, this day, this week, this year, in local time), and
 * each keeps its latest backup: once an hour, day or week is over, which of its backups is kept
 * never changes again, so an old backup isn't replaced by a younger one as time passes.
 */
export type BackupFile = { name: string; at: number; manual?: boolean }

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
export const KEEP_ALL = HOUR
export const KEEP_HOURLY = DAY
export const KEEP_DAILY = 30 * DAY
export const KEEP_WEEKLY = 365 * DAY

const pad = (n: number) => String(n).padStart(2, '0')
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** The bucket a backup of this age falls in, or null when every backup of that age is kept. */
function bucket(at: number, now: number): string | null {
	const age = Math.max(0, now - at)
	const d = new Date(at)
	if (age < KEEP_ALL) return null
	if (age < KEEP_HOURLY) return `h:${dayKey(d)} ${pad(d.getHours())}`
	if (age < KEEP_DAILY) return `d:${dayKey(d)}`
	if (age < KEEP_WEEKLY) {
		// The week's Monday.
		const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))
		return `w:${dayKey(monday)}`
	}
	return `y:${d.getFullYear()}`
}

/** The names of the backups to delete now. */
export function prunable(files: BackupFile[], now: number): string[] {
	const sorted = [...files].sort((a, b) => b.at - a.at)
	const taken = new Set<string>()
	const drop: string[] = []
	sorted.forEach((f, i) => {
		if (f.manual) return
		const key = bucket(f.at, now)
		// The newest of all is kept, and still fills its bucket.
		if (key === null || !taken.has(key)) {
			if (key !== null) taken.add(key)
			return
		}
		if (i === 0) return
		drop.push(f.name)
	})
	return drop
}

/** A backup's file name, from its time: `2026-12-20 11.30.05`, with ` (manual)` for Back Up Now. */
export function backupName(at: number, manual = false): string {
	const d = new Date(at)
	return `${dayKey(d)} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}${manual ? ' (manual)' : ''}`
}

/** Reads a backup's file name (without its extension) back; null when it isn't one. */
export function readBackupName(name: string): BackupFile | null {
	const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2})\.(\d{2})\.(\d{2})( \(manual\))?$/.exec(name)
	if (!m) return null
	const at = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime()
	return Number.isFinite(at) ? { name, at, manual: !!m[7] } : null
}
