import { describe, expect, it } from 'vitest'
import { backupName, prunable, readBackupName, type BackupFile } from './ladder'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
// A Wednesday at noon, local time.
const NOW = new Date(2026, 11, 16, 12, 0, 0).getTime()
const file = (ago: number, manual = false): BackupFile => ({ name: backupName(NOW - ago, manual), at: NOW - ago, manual })
const kept = (files: BackupFile[], now = NOW) => {
	const drop = new Set(prunable(files, now))
	return files.filter((f) => !drop.has(f.name)).map((f) => f.name)
}

describe('the backup ladder', () => {
	it('keeps every backup of the last hour', () => {
		const files = [0, 15, 30, 45, 59].map((m) => file(m * MIN))
		expect(prunable(files, NOW)).toEqual([])
	})

	it('keeps the latest of each clock hour for a day', () => {
		// 10:15, 10:30 and 10:45 two hours ago: only 10:45 stays. 9:50 is another hour.
		const files = [file(75 * MIN), file(90 * MIN), file(105 * MIN), file(130 * MIN)]
		expect(kept(files)).toEqual([files[0].name, files[3].name])
	})

	it('keeps the latest of each day for 30 days', () => {
		const files = [file(2 * DAY), file(2 * DAY + HOUR), file(2 * DAY + 5 * HOUR), file(3 * DAY)]
		expect(kept(files)).toEqual([files[0].name, files[3].name])
	})

	it('keeps the latest of each week for a year, and of each year after', () => {
		// Dec 16 2026 is a Wednesday: 40 and 41 days back are Nov 6 and Nov 5 (one week); 44 is Nov 2 (same week, Monday); 47 is Oct 30 (the week before).
		const weeks = [file(40 * DAY), file(41 * DAY), file(44 * DAY), file(47 * DAY)]
		expect(kept(weeks)).toEqual([weeks[0].name, weeks[3].name])
		const years = [file(400 * DAY), file(420 * DAY), file(800 * DAY), file(810 * DAY)]
		expect(kept(years)).toEqual([years[0].name, years[2].name])
	})

	it('never drops a manual backup or the newest one', () => {
		const files = [file(3 * DAY), file(3 * DAY + HOUR, true), file(3 * DAY + 2 * HOUR, true)]
		expect(prunable(files, NOW)).toEqual([])
		expect(prunable([file(500 * DAY)], NOW)).toEqual([])
	})

	it('keeps the same backup of a finished day however much later it runs', () => {
		const day = [file(2 * DAY), file(2 * DAY + 3 * HOUR), file(2 * DAY + 6 * HOUR)]
		const first = kept(day)
		for (const later of [DAY, 5 * DAY, 20 * DAY]) expect(kept(day, NOW + later)).toEqual(first)
	})

	it('holds about 100 files after a year of a backup every 15 minutes', () => {
		let files: BackupFile[] = []
		const start = NOW - 365 * DAY
		for (let t = start; t <= NOW; t += 15 * MIN) {
			files.push({ name: backupName(t), at: t })
			if (files.length % 96 === 0) {
				const drop = new Set(prunable(files, t))
				files = files.filter((f) => !drop.has(f.name))
			}
		}
		const drop = new Set(prunable(files, NOW))
		files = files.filter((f) => !drop.has(f.name))
		// 4 or 5 of the last hour, 23 or 24 hourly, 29 or 30 daily, about 48 weekly.
		expect(files.length).toBeGreaterThan(95)
		expect(files.length).toBeLessThan(115)
	})

	it('reads its own file names back', () => {
		const at = new Date(2026, 11, 20, 11, 30, 5).getTime()
		expect(backupName(at)).toBe('2026-12-20 11.30.05')
		expect(readBackupName('2026-12-20 11.30.05')).toEqual({ name: '2026-12-20 11.30.05', at, manual: false })
		expect(readBackupName(backupName(at, true))?.manual).toBe(true)
		expect(readBackupName('notes')).toBeNull()
	})
})
