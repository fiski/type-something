import { countWords, firstLine } from './words'

test('countWords splits on whitespace and ignores blanks', () => {
  expect(countWords('')).toBe(0)
  expect(countWords('  \n ')).toBe(0)
  expect(countWords(' one  two\nthree ')).toBe(3)
})

test('firstLine returns the first non-blank line, truncated with an ellipsis', () => {
  expect(firstLine('\n\n  hello there \nmore')).toBe('hello there')
  expect(firstLine('a'.repeat(80), 60)).toBe(`${'a'.repeat(60)}…`)
  expect(firstLine('a'.repeat(60), 60)).toBe('a'.repeat(60))
  expect(firstLine('   ')).toBe('')
})
