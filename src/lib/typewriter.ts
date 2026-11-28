/** Where the typewriter line sits, as a fraction of the visible viewport height. */
export const TYPEWRITER_LINE = 0.45

/** The window scroll position that puts the caret on the typewriter line. Never negative. */
export function typewriterScrollY(m: {
  caretTop: number
  caretHeight: number
  scrollY: number
  viewTop: number
  viewHeight: number
}): number {
  const y = m.scrollY + m.caretTop + m.caretHeight / 2 - (m.viewTop + TYPEWRITER_LINE * m.viewHeight)
  return Math.max(0, y)
}

/**
 * Scrolls the page so the caret sits on the typewriter line. Instant when reduced motion is preferred, or when asked:
 * a caret that was not just typed (an entry opening, settings closing) jumps into place rather than gliding.
 */
export function scrollCaretToLine(caret: HTMLElement, { instant = false }: { instant?: boolean } = {}): void {
  const rect = caret.getBoundingClientRect()
  const vv = window.visualViewport
  const top = typewriterScrollY({
    caretTop: rect.top,
    caretHeight: rect.height,
    scrollY: window.scrollY,
    viewTop: vv?.offsetTop ?? 0,
    viewHeight: vv?.height ?? window.innerHeight,
  })
  // Already there: a scroll by less than a pixel shows only as a nudge on a phone, so leave the page be.
  if (Math.abs(top - window.scrollY) < 1) return
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top, behavior: instant || reduce ? 'instant' : 'smooth' })
}
