import type { Entry } from '../db/db'
import { entriesToMarkdown, entryFilename, entryToMarkdown, exportDate } from './markdown'

const e = (over: Partial<Entry> = {}): Entry => ({
  id: 'x', createdAt: new Date(2026, 10, 27, 8, 5).getTime(), updatedAt: 1, text: 'hello', mode: 'free', promptHidden: true, activeMs: 0, ...over,
})

test('dates are absolute', () => {
  expect(exportDate(new Date(2026, 10, 27, 8, 5).getTime())).toBe('Fri 27 Nov 2026, 08:05')
})

test('one entry: heading, then the text as written', () => {
  expect(entryToMarkdown(e({ text: '  line one\nline two\n\n' }))).toBe('# Fri 27 Nov 2026, 08:05\n\nline one\nline two\n')
})

test('a shown prompt is included, a hidden one is not', () => {
  expect(entryToMarkdown(e({ promptText: 'What now?', promptHidden: false }))).toContain('*What now?*')
  expect(entryToMarkdown(e({ promptText: 'Secret', promptHidden: true }))).not.toContain('Secret')
})

test('all entries: one file, oldest first, entries as second-level headings', () => {
  const md = entriesToMarkdown([
    e({ id: 'b', text: 'second', createdAt: new Date(2026, 10, 28, 9).getTime() }),
    e({ id: 'a', text: 'first' }),
  ])
  expect(md).toBe(
    '# type something\n\n## Fri 27 Nov 2026, 08:05\n\nfirst\n\n## Sat 28 Nov 2026, 09:00\n\nsecond\n',
  )
})

test.each([
  ['Dear diary: today was… odd!', '2026-11-27-dear-diary-today-was-odd.md'],
  ['Über Größe/Ärger', '2026-11-27-über-größe-ärger.md'],
  ['one two three four five six seven', '2026-11-27-one-two-three-four-five-six.md'],
  ['?!', '2026-11-27.md'],
])('file name for %j', (text, name) => {
  expect(entryFilename(e({ text }))).toBe(name)
})
