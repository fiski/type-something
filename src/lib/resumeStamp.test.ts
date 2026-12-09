import { RESUME_GAP_MS, resumeStamp } from './resumeStamp'

const now = new Date(2026, 11, 9, 14, 32).getTime() // Wed 9 Dec 2026
const hourAgo = now - RESUME_GAP_MS

test('stamps text added at the end after an hour', () => {
  expect(resumeStamp('Morning.', 'Morning.A', 9, hourAgo, now)).toBe('\n\n— 14:32\n\n')
})

test('existing trailing newlines count toward the gap', () => {
  expect(resumeStamp('a\n', 'a\nB', 3, hourAgo, now)).toBe('\n— 14:32\n\n')
  expect(resumeStamp('a\n\n', 'a\n\nB', 4, hourAgo, now)).toBe('— 14:32\n\n')
})

test('a pasted addition at the end is stamped too', () => {
  expect(resumeStamp('a', 'a pasted text', 13, hourAgo, now)).toBe('\n\n— 14:32\n\n')
})

test('no stamp under an hour', () => {
  expect(resumeStamp('Morning.', 'Morning.A', 9, hourAgo + 1, now)).toBeNull()
})

test('no stamp on blank text', () => {
  expect(resumeStamp('  \n', '  \nA', 4, hourAgo, now)).toBeNull()
  expect(resumeStamp('', 'A', 1, hourAgo, now)).toBeNull()
})

test('no stamp for edits that are not at the end', () => {
  expect(resumeStamp('Morning.', 'XMorning.', 1, hourAgo, now)).toBeNull()
  expect(resumeStamp('Morning.', 'Morning.A', 8, hourAgo, now)).toBeNull()
  expect(resumeStamp('Morning.', 'Morning', 7, hourAgo, now)).toBeNull()
})

test('a different day shows the day', () => {
  const lastNight = new Date(2026, 11, 8, 22).getTime()
  expect(resumeStamp('a', 'aB', 2, lastNight, now)).toBe('\n\n— Wed 9 Dec, 14:32\n\n')
})

test('no stamp for whitespace alone: it waits for the first real character', () => {
  expect(resumeStamp('Morning.', 'Morning.\n', 9, hourAgo, now)).toBeNull()
  expect(resumeStamp('Morning.', 'Morning. ', 9, hourAgo, now)).toBeNull()
})
