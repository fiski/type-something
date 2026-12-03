import { afterEach, expect, test, vi } from 'vitest'
import { scrollCaretToLine, typewriterScrollY } from './typewriter'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test('puts the caret line at 45% of the visible viewport', () => {
  expect(typewriterScrollY({ caretTop: 600, caretHeight: 30, scrollY: 100, viewTop: 0, viewHeight: 800 })).toBe(355)
})

test('uses the visual viewport offset and height when the keyboard is up', () => {
  expect(typewriterScrollY({ caretTop: 600, caretHeight: 30, scrollY: 100, viewTop: 50, viewHeight: 400 })).toBe(485)
})

test('never scrolls above the top of the page', () => {
  expect(typewriterScrollY({ caretTop: 10, caretHeight: 30, scrollY: 0, viewTop: 0, viewHeight: 800 })).toBe(0)
})

test('scrolls the window so the caret sits on the typewriter line', () => {
  vi.stubGlobal('innerHeight', 800)
  vi.stubGlobal('scrollY', 100)
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const caret = document.createElement('span')
  vi.spyOn(caret, 'getBoundingClientRect').mockReturnValue({ top: 600, height: 30 } as DOMRect)

  scrollCaretToLine(caret)

  expect(scrollTo).toHaveBeenCalledWith({ top: 355, behavior: 'smooth' })
})

test('does not scroll when the caret is already on the line, or less than a pixel off', () => {
  vi.stubGlobal('innerHeight', 800)
  vi.stubGlobal('scrollY', 355.4)
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const caret = document.createElement('span')
  vi.spyOn(caret, 'getBoundingClientRect').mockReturnValue({ top: 600 - 255, height: 30 } as DOMRect)

  scrollCaretToLine(caret)

  expect(scrollTo).not.toHaveBeenCalled()
})

test('uses instant scrolling when the user prefers reduced motion', () => {
  vi.stubGlobal('innerHeight', 800)
  vi.stubGlobal('scrollY', 100)
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }))
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const caret = document.createElement('span')
  vi.spyOn(caret, 'getBoundingClientRect').mockReturnValue({ top: 600, height: 30 } as DOMRect)

  scrollCaretToLine(caret)

  expect(scrollTo).toHaveBeenCalledWith({ top: 355, behavior: 'instant' })
})

test('can be asked to jump at once, for a caret that was not just typed', () => {
  vi.stubGlobal('innerHeight', 800)
  vi.stubGlobal('scrollY', 100)
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const caret = document.createElement('span')
  vi.spyOn(caret, 'getBoundingClientRect').mockReturnValue({ top: 600, height: 30 } as DOMRect)

  scrollCaretToLine(caret, { instant: true })

  expect(scrollTo).toHaveBeenCalledWith({ top: 355, behavior: 'instant' })
})

test('uses the visual viewport when present', () => {
  vi.stubGlobal('innerHeight', 800)
  vi.stubGlobal('scrollY', 100)
  // As the spec has it: the visible area starts offsetTop below the top of the layout viewport.
  vi.stubGlobal('visualViewport', { offsetTop: 50, pageTop: 150, height: 400 })
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const caret = document.createElement('span')
  vi.spyOn(caret, 'getBoundingClientRect').mockReturnValue({ top: 600, height: 30 } as DOMRect)

  scrollCaretToLine(caret)

  expect(scrollTo).toHaveBeenCalledWith({ top: 485, behavior: 'smooth' })
})

test('ignores an offsetTop that does not match where the visible area is, as on iOS with the keyboard up', () => {
  // Logged on an iPhone: offsetTop counts from where the page was when the keyboard opened, while the visible area
  // starts right at the scroll position (pageTop equals scrollY). Trusting offsetTop scrolled the page short by it,
  // and each scroll then depended on the last, so the page swung back and forth with every new line.
  vi.stubGlobal('innerHeight', 683)
  vi.stubGlobal('scrollY', 100)
  vi.stubGlobal('visualViewport', { offsetTop: 60, pageTop: 100, height: 400 })
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const caret = document.createElement('span')
  vi.spyOn(caret, 'getBoundingClientRect').mockReturnValue({ top: 600, height: 30 } as DOMRect)

  scrollCaretToLine(caret)

  // 100 + 600 + 15 - 0.45 * 400: the caret's middle on the line, measured from the top of what is visible.
  expect(scrollTo).toHaveBeenCalledWith({ top: 535, behavior: 'smooth' })
})

test('a different line puts the caret that far down instead', () => {
  // Line at a third of 600px = 200px from the top: the caret's middle (500 + 10) moves up 310px.
  expect(typewriterScrollY({ caretTop: 500, caretHeight: 20, scrollY: 0, viewTop: 0, viewHeight: 600, line: 1 / 3 })).toBe(310)
})
