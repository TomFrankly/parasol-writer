/** "3:41 PM" today, "Yesterday", the weekday within a week, else "Dec 2" (or "Dec 2, 2025" in another year). The Notes demo's. */
export function shortDate(at: number | string, now = new Date()): string {
	const d = new Date(at)
	const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
	const days = Math.round((day(now) - day(d)) / 86_400_000)
	if (days === 0) return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
	if (days === 1) return 'Yesterday'
	if (days > 1 && days < 7) return d.toLocaleDateString('en-US', { weekday: 'long' })
	return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })
}
