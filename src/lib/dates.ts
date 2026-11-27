const startOfDay = (ts: number) => {
  const d = new Date(ts)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** Heading for a history group: "Today", "Yesterday", "Tue 24 Nov", or "Mon 24 Nov 2025". */
export function dayLabel(ts: number, now: number): string {
  const today = startOfDay(now)
  const day = startOfDay(ts)
  if (day === today) return 'Today'
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  if (day === yesterday.getTime()) return 'Yesterday'

  const d = new Date(ts)
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'short' })
  const month = d.toLocaleDateString('en-GB', { month: 'short' })
  const label = `${weekday} ${d.getDate()} ${month}`
  return d.getFullYear() === new Date(now).getFullYear() ? label : `${label} ${d.getFullYear()}`
}
