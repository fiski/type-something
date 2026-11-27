import { DONE_REASSURANCE, doneCopy, formatDuration } from './doneCopy'

test('formatDuration', () => {
  expect(formatDuration(0)).toBe('under a minute')
  expect(formatDuration(59_999)).toBe('under a minute')
  expect(formatDuration(60_000)).toBe('1 minute')
  expect(formatDuration(9 * 60_000 + 20_000)).toBe('9 minutes')
})

test('new entry copy', () => {
  expect(doneCopy({ isNew: true, wordsAdded: 312, totalWords: 312, activeMs: 9 * 60_000 })).toEqual({
    headline: 'You wrote 312 words in 9 minutes.',
  })
  expect(doneCopy({ isNew: true, wordsAdded: 1, totalWords: 1, activeMs: 3_000 }).headline).toBe(
    'You wrote 1 word in under a minute.',
  )
})

test('reopened entry copy', () => {
  expect(doneCopy({ isNew: false, wordsAdded: 45, totalWords: 357, activeMs: 180_000 })).toEqual({
    headline: 'You added 45 words in 3 minutes.',
    total: '357 words in total.',
  })
  expect(doneCopy({ isNew: false, wordsAdded: 0, totalWords: 40, activeMs: 0 }).headline).toBe(
    'You added 0 words in under a minute.',
  )
  expect(doneCopy({ isNew: false, wordsAdded: 2, totalWords: 1, activeMs: 0 }).total).toBe('1 word in total.')
})

test('reassurance copy', () => {
  expect(DONE_REASSURANCE).toBe("It's saved. You can always come back and type more.")
})
