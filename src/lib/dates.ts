export const startOfDay = (ts: number) => {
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

  return absoluteDay(ts, now)
}

/** "Tue 24 Nov", or "Mon 24 Nov 2025" outside the current year. Never "Today": for text that outlives the day. */
export function absoluteDay(ts: number, now: number): string {
  const d = new Date(ts)
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'short' })
  const month = d.toLocaleDateString('en-GB', { month: 'short' })
  const label = `${weekday} ${d.getDate()} ${month}`
  return d.getFullYear() === new Date(now).getFullYear() ? label : `${label} ${d.getFullYear()}`
}

/** "just now", "5 minutes ago", "3 hours ago", "yesterday", or "on Tue 24 Nov". */
export function relativeTime(ts: number, now: number): string {
  const minutes = Math.floor((now - ts) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`
  const label = dayLabel(ts, now)
  return label === 'Yesterday' ? 'yesterday' : `on ${label}`
}

/** "09:05": the 24-hour clock. */
export function clockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

/** "Yesterday, 09:05", "Tue 24 Nov, 14:30". */
export function dayAndTime(ts: number, now: number): string {
  return `${dayLabel(ts, now)}, ${clockTime(ts)}`
}

const EDITED_AFTER_MS = 60 * 60 * 1000

/**
 * "edited Today, 10:00", or null when the last edit came within an hour of the start (it belongs to the same
 * sitting, so it would only repeat the time) or isn't known (entries from before edits were tracked).
 */
export function editedLabel(entry: { createdAt: number; editedAt?: number }, now: number): string | null {
  if (entry.editedAt === undefined || entry.editedAt - entry.createdAt <= EDITED_AFTER_MS) return null
  return `edited ${dayAndTime(entry.editedAt, now)}`
}
