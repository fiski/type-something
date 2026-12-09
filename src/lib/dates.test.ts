import { absoluteDay, clockTime, dayAndTime, dayLabel, editedLabel } from './dates'

const now = new Date(2026, 10, 27, 15).getTime() // Fri 27 Nov 2026

test('Today and Yesterday by local calendar day', () => {
  expect(dayLabel(new Date(2026, 10, 27, 1).getTime(), now)).toBe('Today')
  expect(dayLabel(new Date(2026, 10, 26, 23).getTime(), now)).toBe('Yesterday')
})

test('older days show weekday, day and month; year only if different', () => {
  expect(dayLabel(new Date(2026, 10, 24, 9).getTime(), now)).toBe('Tue 24 Nov')
  expect(dayLabel(new Date(2025, 10, 24, 9).getTime(), now)).toBe('Mon 24 Nov 2025')
})

test('clockTime and dayAndTime use the 24-hour clock', () => {
  expect(clockTime(new Date(2026, 10, 26, 9, 5).getTime())).toBe('09:05')
  expect(dayAndTime(new Date(2026, 10, 26, 9, 5).getTime(), now)).toBe('Yesterday, 09:05')
})

test('editedLabel only speaks up when the last edit came over an hour after the start', () => {
  const created = new Date(2026, 10, 27, 8).getTime()
  expect(editedLabel({ createdAt: created }, now)).toBeNull()
  expect(editedLabel({ createdAt: created, editedAt: created + 59 * 60_000 }, now)).toBeNull()
  expect(editedLabel({ createdAt: created, editedAt: created + 60 * 60_000 }, now)).toBeNull()
  expect(editedLabel({ createdAt: created, editedAt: created + 2 * 60 * 60_000 }, now)).toBe('edited Today, 10:00')
})

test('absoluteDay never says Today or Yesterday; year only if different', () => {
  expect(absoluteDay(now, now)).toBe('Fri 27 Nov')
  expect(absoluteDay(new Date(2025, 10, 24, 9).getTime(), now)).toBe('Mon 24 Nov 2025')
})
