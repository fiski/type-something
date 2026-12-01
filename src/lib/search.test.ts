import { matches, snippet } from './search'

test('matches is a case-insensitive substring test, ignoring surrounding spaces', () => {
  expect(matches('The Quiet Morning', 'quiet m')).toBe(true)
  expect(matches('The Quiet Morning', '  MORNING ')).toBe(true)
  expect(matches('The Quiet Morning', 'evening')).toBe(false)
  expect(matches('anything', '   ')).toBe(true)
})

test('snippet shows the match with a little context, collapsing line breaks', () => {
  const text = `opening line\n${'filler '.repeat(20)}the hidden word\nis here ${'tail '.repeat(20)}`
  const s = snippet(text, 'HIDDEN')!
  expect(s).toContain('the hidden word is here')
  expect(s.startsWith('…')).toBe(true)
  expect(s.endsWith('…')).toBe(true)
  expect(s.length).toBeLessThan(90)
})

test('snippet has no ellipsis at the edges of the text, and is null without a match', () => {
  expect(snippet('short match', 'match')).toBe('short match')
  expect(snippet('short', 'nope')).toBeNull()
})
