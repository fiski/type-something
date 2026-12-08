import { act, renderHook } from '@testing-library/react'
import {
  applyFont,
  dimUnit,
  getFont,
  getIdleDim,
  resetIdleDimForTests,
  setIdleDim,
  getTextSize,
  getWordCountShown,
  resetWordCountForTests,
  setWordCountShown,
  resetTextSizeForTests,
  setTextSize,
  getWritingPrefs,
  isCentred,
  resetFontForTests,
  resetWritingPrefsForTests,
  setFont,
  setWritingPrefs,
  useWritingPrefs,
} from './prefs'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  resetWritingPrefsForTests()
  resetFontForTests()
  resetWordCountForTests()
  document.head.querySelectorAll('link[data-font-link]').forEach((l) => l.remove())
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

test('remembers a dyslexia font', () => {
  setFont('lexend')
  resetFontForTests()
  expect(getFont()).toBe('lexend')
})

test('applyFont lexend adds the Google Fonts link once', () => {
  applyFont('lexend')
  applyFont('lexend')
  const links = document.head.querySelectorAll('link[data-font-link="lexend"]')
  expect(links).toHaveLength(1)
  expect(links[0]).toHaveAttribute('href', 'https://fonts.googleapis.com/css2?family=Lexend:wght@400;700&display=swap')
  expect(links[0]).toHaveAttribute('rel', 'stylesheet')
  expect(document.documentElement.dataset.font).toBe('lexend')
})

test('other fonts make no request to Google', () => {
  applyFont('atkinson')
  applyFont('mono')
  expect(document.head.querySelector('link[data-font-link]')).toBeNull()
})

test('applyFont sets the data-font attribute', () => {
  applyFont('quattro')
  expect(document.documentElement.dataset.font).toBe('quattro')
})

test('writing prefs default to paragraph', () => {
  expect(getWritingPrefs()).toEqual({ focus: 'paragraph', lastFocus: 'paragraph' })
})

test('writing prefs are remembered', () => {
  setWritingPrefs({ focus: 'paragraph' })
  expect(localStorage.getItem('ts.focus')).toBe('paragraph')
  expect(localStorage.getItem('ts.lastFocus')).toBe('paragraph')
  expect(getWritingPrefs()).toEqual({ focus: 'paragraph', lastFocus: 'paragraph' })
  resetWritingPrefsForTests()
  expect(getWritingPrefs()).toEqual({ focus: 'paragraph', lastFocus: 'paragraph' })
})

test('turning focus off keeps the last kind', () => {
  setWritingPrefs({ focus: 'paragraph' })
  setWritingPrefs({ focus: 'off' })
  expect(getWritingPrefs()).toEqual({ focus: 'off', lastFocus: 'paragraph' })
  expect(localStorage.getItem('ts.lastFocus')).toBe('paragraph')
})

test('unknown stored values fall back', () => {
  localStorage.setItem('ts.focus', 'loud')
  localStorage.setItem('ts.lastFocus', 'off')
  expect(getWritingPrefs()).toEqual({ focus: 'paragraph', lastFocus: 'paragraph' })
})

test('blocked storage still toggles for this page', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  expect(getWritingPrefs().focus).toBe('paragraph')
  expect(() => setWritingPrefs({ focus: 'off' })).not.toThrow()
  expect(getWritingPrefs().focus).toBe('off')
})

test.each([
  ['off', false, null],
  ['typewriter', true, null],
  ['sentence', true, 'sentence'],
  ['paragraph', true, 'paragraph'],
  ['trail', true, 'trail'],
  ['pixel', true, 'pixel'],
] as const)('focus %s: centred %s, dims %s', (focus, centred, unit) => {
  const prefs = { focus, lastFocus: 'typewriter' } as const
  expect(isCentred(prefs)).toBe(centred)
  expect(dimUnit(prefs)).toBe(unit)
})

test('subscribers hear changes', () => {
  const { result } = renderHook(() => useWritingPrefs())
  act(() => result.current[1]({ focus: 'sentence' }))
  expect(result.current[0].focus).toBe('sentence')
})

test('text size defaults to 20, remembers a choice, and ignores sizes off the stops', () => {
  expect(getTextSize()).toBe(20)
  setTextSize(24)
  resetTextSizeForTests()
  expect(getTextSize()).toBe(24)
  localStorage.setItem('ts.textSize', '19')
  resetTextSizeForTests()
  expect(getTextSize()).toBe(20)
  localStorage.setItem('ts.textSize', 'big')
  resetTextSizeForTests()
  expect(getTextSize()).toBe(20)
  resetTextSizeForTests()
})

test('the word count is off until turned on, and remembered', () => {
  expect(getWordCountShown()).toBe(false)
  setWordCountShown(true)
  expect(localStorage.getItem('ts.wordCount')).toBe('on')
  resetWordCountForTests()
  expect(getWordCountShown()).toBe(true)
  setWordCountShown(false)
  resetWordCountForTests()
  expect(getWordCountShown()).toBe(false)
})

test('dimming when idle is on until turned off, and remembered', () => {
  expect(getIdleDim()).toBe(true)
  setIdleDim(false)
  expect(localStorage.getItem('ts.idleDim')).toBe('off')
  resetIdleDimForTests()
  expect(getIdleDim()).toBe(false)
  setIdleDim(true)
  resetIdleDimForTests()
  expect(getIdleDim()).toBe(true)
})
