import { dayLabel } from './dates'

const now = new Date(2026, 10, 27, 15).getTime() // Fri 27 Nov 2026

test('Today and Yesterday by local calendar day', () => {
  expect(dayLabel(new Date(2026, 10, 27, 1).getTime(), now)).toBe('Today')
  expect(dayLabel(new Date(2026, 10, 26, 23).getTime(), now)).toBe('Yesterday')
})

test('older days show weekday, day and month; year only if different', () => {
  expect(dayLabel(new Date(2026, 10, 24, 9).getTime(), now)).toBe('Tue 24 Nov')
  expect(dayLabel(new Date(2025, 10, 24, 9).getTime(), now)).toBe('Mon 24 Nov 2025')
})
