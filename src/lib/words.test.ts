import { countWords } from './words'

test('countWords splits on whitespace and ignores blanks', () => {
  expect(countWords('')).toBe(0)
  expect(countWords('  \n ')).toBe(0)
  expect(countWords(' one  two\nthree ')).toBe(3)
})
