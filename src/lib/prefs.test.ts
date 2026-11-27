import { act, renderHook } from '@testing-library/react'
import {
  applyFont,
  getFont,
  getWritingPrefs,
  resetWritingPrefsForTests,
  setFont,
  setWritingPrefs,
  useWritingPrefs,
} from './prefs'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  resetWritingPrefsForTests()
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

test('writing prefs default to all off', () => {
  expect(getWritingPrefs()).toEqual({ focus: 'off', focusUnit: 'sentence', typewriter: false })
})

test('writing prefs are remembered', () => {
  setWritingPrefs({ focus: 'paragraph', typewriter: true })
  expect(localStorage.getItem('ts.focus')).toBe('paragraph')
  expect(localStorage.getItem('ts.focusUnit')).toBe('paragraph')
  expect(localStorage.getItem('ts.typewriter')).toBe('true')
  expect(getWritingPrefs()).toEqual({ focus: 'paragraph', focusUnit: 'paragraph', typewriter: true })
})

test('turning focus off keeps the unit', () => {
  setWritingPrefs({ focus: 'paragraph' })
  setWritingPrefs({ focus: 'off' })
  expect(getWritingPrefs().focus).toBe('off')
  expect(getWritingPrefs().focusUnit).toBe('paragraph')
})

test('unknown stored values fall back', () => {
  localStorage.setItem('ts.focus', 'loud')
  localStorage.setItem('ts.typewriter', 'yes')
  expect(getWritingPrefs()).toEqual({ focus: 'off', focusUnit: 'sentence', typewriter: false })
})

test('blocked storage still toggles for this page', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  expect(() => setWritingPrefs({ typewriter: true })).not.toThrow()
  expect(getWritingPrefs().typewriter).toBe(true)
})

test('subscribers hear changes', () => {
  const { result } = renderHook(() => useWritingPrefs())
  act(() => result.current[1]({ focus: 'sentence' }))
  expect(result.current[0].focus).toBe('sentence')
})
