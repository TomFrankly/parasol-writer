/**
 * Calendar days and clock times, for formula dates.
 *
 * A value with no time is a calendar day and keeps that day in every zone.
 * A value with a time is an absolute instant and is shown on the local clock.
 * parseDate stores a date-only ISO value as UTC midnight. That instant
 * is still a calendar day, so display uses the UTC date and leaves the time off.
 */

const CALENDAR_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(n: number): string {
	return String(n).padStart(2, '0');
}

/** Local YYYY-MM-DD. This is the day on the user's clock, not the UTC day. */
export function localCalendarDay(date: Date): string {
	return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function calendarDayFromParts(value: string): Date | null {
	const match = CALENDAR_DAY.exec(value);
	if (!match) return null;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(year, month - 1, day);
	if (
		date.getFullYear() !== year ||
		date.getMonth() !== month - 1 ||
		date.getDate() !== day
	) {
		return null;
	}
	return date;
}

/**
 * The calendar day a stored value names, when it has no time.
 * Formula parseDate stores that day as UTC midnight.
 */
export function storedCalendarDay(
	value: string,
): { year: number; month: number; day: number } | null {
	const trimmed = value.trim();
	const match = CALENDAR_DAY.exec(trimmed);
	if (match) {
		if (!calendarDayFromParts(trimmed)) return null;
		return {
			year: Number(match[1]),
			month: Number(match[2]),
			day: Number(match[3]),
		};
	}
	const date = new Date(trimmed);
	if (Number.isNaN(date.getTime()) || !isUtcMidnight(date)) return null;
	return {
		year: date.getUTCFullYear(),
		month: date.getUTCMonth() + 1,
		day: date.getUTCDate(),
	};
}

function isUtcMidnight(date: Date): boolean {
	return (
		date.getUTCHours() === 0 &&
		date.getUTCMinutes() === 0 &&
		date.getUTCSeconds() === 0 &&
		date.getUTCMilliseconds() === 0
	);
}

/**
 * yyyy/MM/dd. A clock time is the local hour and minute.
 * A calendar day, including formula UTC midnight, has no time.
 */
export function formatStoredDate(value: string): string {
	const trimmed = value.trim();
	const day = CALENDAR_DAY.exec(trimmed);
	if (day) return `${day[1]}/${day[2]}/${day[3]}`;
	const date = new Date(trimmed);
	if (Number.isNaN(date.getTime())) return value;
	if (isUtcMidnight(date)) {
		return `${date.getUTCFullYear()}/${pad2(date.getUTCMonth() + 1)}/${pad2(date.getUTCDate())}`;
	}
	return `${date.getFullYear()}/${pad2(date.getMonth() + 1)}/${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}
