import { absoluteDay, clockTime, startOfDay } from './dates'

/** How long the text must have gone unchanged before typing at its end starts a new, timed part. */
export const RESUME_GAP_MS = 60 * 60 * 1000

/**
 * The time line to insert at `prev.length` when `next` adds to the end of `prev` after a gap, or null.
 * "\n\n— 14:32\n\n", with the day when the last change was on another day. Trailing newlines already in `prev`
 * count toward the blank line before it.
 */
export function resumeStamp(prev: string, next: string, caret: number, lastChange: number, now: number): string | null {
  if (prev.trim() === '' || next.length <= prev.length || !next.startsWith(prev) || caret !== next.length) return null
  // Enter or a space alone waits for the first real character, so the time line lands right above it.
  if (isWhitespaceAppend(prev, next)) return null
  if (now - lastChange < RESUME_GAP_MS) return null
  const time = clockTime(now)
  const label = startOfDay(lastChange) === startOfDay(now) ? time : `${absoluteDay(now, now)}, ${time}`
  const trailing = prev.length - prev.replace(/\n+$/, '').length
  return `${'\n'.repeat(Math.max(0, 2 - trailing))}— ${label}\n\n`
}

/** True when `next` is `prev` with only whitespace added at the end. */
export function isWhitespaceAppend(prev: string, next: string): boolean {
  return next.length > prev.length && next.startsWith(prev) && next.slice(prev.length).trim() === ''
}
