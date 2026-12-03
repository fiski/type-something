/** Where the typewriter line sits, as a fraction of the visible viewport height. */
export const TYPEWRITER_LINE = 0.45
/**
 * On a phone, just below the middle of the strip the keyboard leaves. A third of the way down sat right under the
 * top bar, where it looked no different from focus being off.
 */
export const PHONE_TYPEWRITER_LINE = 0.53

/** The window scroll position that puts the caret on the typewriter line. Never negative. */
export function typewriterScrollY(m: {
  caretTop: number
  caretHeight: number
  scrollY: number
  viewTop: number
  viewHeight: number
  line?: number
}): number {
  const line = m.line ?? TYPEWRITER_LINE
  const y = m.scrollY + m.caretTop + m.caretHeight / 2 - (m.viewTop + line * m.viewHeight)
  return Math.max(0, y)
}

/**
 * Scrolls the page so the caret sits on the typewriter line. Instant when reduced motion is preferred, or when asked:
 * a caret that was not just typed (an entry opening, settings closing) jumps into place rather than gliding.
 */
export function scrollCaretToLine(
  caret: HTMLElement,
  { instant = false, line = TYPEWRITER_LINE }: { instant?: boolean; line?: number } = {},
): void {
  const rect = caret.getBoundingClientRect()
  const vv = window.visualViewport
  const top = typewriterScrollY({
    caretTop: rect.top,
    caretHeight: rect.height,
    scrollY: window.scrollY,
    // How far below the caret's measuring origin the visible area starts. Not offsetTop: on iOS with the keyboard up
    // it counts from where the page was when the keyboard opened, while the visible area starts at the scroll
    // position. pageTop minus scrollY is the same as offsetTop wherever the two agree.
    viewTop: vv ? vv.pageTop - window.scrollY : 0,
    viewHeight: vv?.height ?? window.innerHeight,
    line,
  })
  // Already there: a scroll by less than a pixel shows only as a nudge on a phone, so leave the page be.
  if (Math.abs(top - window.scrollY) < 1) return
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top, behavior: instant || reduce ? 'instant' : 'smooth' })
}
