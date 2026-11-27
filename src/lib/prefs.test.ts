import { applyFont, getFont, setFont } from './prefs'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

test('defaults to duo and remembers a choice', () => {
  expect(getFont()).toBe('duo')
  setFont('mono')
  expect(getFont()).toBe('mono')
})

test('ignores unknown stored values', () => {
  localStorage.setItem('ts.font', 'comic-sans')
  expect(getFont()).toBe('duo')
})

test('falls back to duo when storage throws', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  expect(getFont()).toBe('duo')
  expect(() => setFont('mono')).not.toThrow()
})

test('applyFont sets the data-font attribute', () => {
  applyFont('quattro')
  expect(document.documentElement.dataset.font).toBe('quattro')
})
