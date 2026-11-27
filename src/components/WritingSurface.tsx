import { useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode, RefObject, SyntheticEvent } from 'react'
import { focusSpan } from '../lib/focusSpan'
import type { WritingPrefs } from '../lib/prefs'

type Props = {
  value: string
  onChange: (text: string) => void
  onBlur: () => void
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void
  prefs: WritingPrefs
  textareaRef: RefObject<HTMLTextAreaElement | null>
  caretRef: RefObject<HTMLSpanElement | null>
  onCaretMove?: () => void
}

// The plain textarea, exactly as the write page had it before focus and typewriter existed.
const PLAIN = 'w-full flex-1 resize-none bg-transparent pb-32 text-xl leading-relaxed outline-none'

// Everything that decides where a glyph lands. Both layers take this one string so they cannot drift:
// if the mirror wraps a line differently from the textarea, the visible text doubles or shifts.
const METRICS = 'w-full pb-32 text-xl leading-relaxed whitespace-pre-wrap break-words [tab-size:8]'

export function WritingSurface({
  value,
  onChange,
  onBlur,
  onKeyDown,
  prefs,
  textareaRef,
  caretRef,
  onCaretMove,
}: Props) {
  const [sel, setSel] = useState({ start: 0, end: 0 })
  const caretMoved = useRef(false)
  // Report a keyboard caret move only once the mirror has re-rendered, so the marker is already in place.
  useLayoutEffect(() => {
    if (!caretMoved.current) return
    caretMoved.current = false
    onCaretMove?.()
  })
  const focusOn = prefs.focus !== 'off'
  const layered = focusOn || prefs.typewriter

  if (!layered) {
    return (
      <textarea
        ref={textareaRef}
        aria-label="Write"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        className={PLAIN}
      />
    )
  }

  const track = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    const { selectionStart, selectionEnd } = e.currentTarget
    setSel((prev) => (prev.start === selectionStart && prev.end === selectionEnd ? prev : { start: selectionStart, end: selectionEnd }))
  }
  // Keyboard input and navigation only: a pointer selection must not scroll the page under the mouse.
  // Always a fresh object, so this commits a render and the flag is spent now, never on a later pointer selection.
  const trackAndMove = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    caretMoved.current = true
    setSel({ start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd })
  }

  const len = value.length
  const selStart = Math.min(sel.start, len)
  const selEnd = Math.min(sel.end, len)
  const span = focusOn ? focusSpan(value, selStart, selEnd, prefs.focus === 'paragraph' ? 'paragraph' : 'sentence') : null
  const activeStart = span ? span.start : len
  const activeEnd = span ? span.end : len

  const caret = <span data-caret ref={caretRef} />
  const withCaret = (from: number, to: number): ReactNode => (
    <>
      {value.slice(from, selEnd)}
      {caret}
      {value.slice(selEnd, to)}
    </>
  )
  const region = selEnd < activeStart ? 'before' : selEnd < activeEnd ? 'inside' : 'after'
  const before = region === 'before' ? withCaret(0, activeStart) : value.slice(0, activeStart)
  const inside = region === 'inside' ? withCaret(activeStart, activeEnd) : value.slice(activeStart, activeEnd)
  const after = region === 'after' ? withCaret(activeEnd, len) : value.slice(activeEnd)

  return (
    <div className="relative w-full flex-1">
      <div
        data-testid="mirror"
        aria-hidden="true"
        className={`${METRICS} ${focusOn ? 'text-dim' : 'invisible'}`}
      >
        {before}
        {span && (
          <span data-active className="text-fg">
            {inside}
          </span>
        )}
        {after}
        {/* Zero-width space: a trailing newline still makes a line, as it does in the textarea. */}
        {'​'}
      </div>
      <textarea
        ref={textareaRef}
        aria-label="Write"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        onSelect={track}
        onKeyUp={trackAndMove}
        onInput={trackAndMove}
        className={`${METRICS} absolute inset-0 h-full resize-none overflow-hidden bg-transparent outline-none ${
          focusOn ? 'text-transparent caret-fg' : ''
        }`}
      />
    </div>
  )
}
