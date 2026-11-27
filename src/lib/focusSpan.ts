import type { FocusUnit } from './prefs'

type Span = { start: number; end: number }

const FALLBACK = /[^.!?]*(?:[.!?]+["'”’)\]]*\s*|$)/g

function sentenceSegments(paragraph: string): string[] {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' })
    return Array.from(segmenter.segment(paragraph), (s) => s.segment)
  }
  return (paragraph.match(FALLBACK) ?? []).filter((s) => s.length > 0)
}

function paragraphBounds(text: string, pos: number): Span {
  const prev = pos > 0 ? text.lastIndexOf('\n', pos - 1) : -1
  const next = text.indexOf('\n', pos)
  return { start: prev + 1, end: next === -1 ? text.length : next }
}

function spanAt(text: string, pos: number, unit: FocusUnit): Span {
  const para = paragraphBounds(text, pos)
  if (unit === 'paragraph') return para

  const segments = sentenceSegments(text.slice(para.start, para.end))
  let offset = para.start
  for (let i = 0; i < segments.length; i++) {
    const segEnd = offset + segments[i].length
    const isLast = i === segments.length - 1
    if (pos < segEnd) return { start: offset, end: segEnd }
    if (isLast && pos === segEnd) {
      // Caret after trailing whitespace: a new sentence is starting.
      if (/\s$/.test(segments[i])) return { start: pos, end: pos }
      return { start: offset, end: segEnd }
    }
    offset = segEnd
  }
  return { start: pos, end: pos }
}

export function focusSpan(
  text: string,
  selStart: number,
  selEnd: number,
  unit: FocusUnit,
): Span {
  const start = spanAt(text, selStart, unit).start
  const end = selStart === selEnd ? spanAt(text, selStart, unit).end : spanAt(text, selEnd, unit).end
  return { start, end }
}
