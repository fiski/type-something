import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode, Ref, RefObject, SyntheticEvent } from 'react'
import { focusSpan } from '../lib/focusSpan'
import { dimUnit, isCentred, type WritingPrefs } from '../lib/prefs'

type Props = {
  value: string
  onChange: (text: string) => void
  onBlur: () => void
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void
  prefs: WritingPrefs
  textareaRef: RefObject<HTMLTextAreaElement | null>
  caretRef: RefObject<HTMLSpanElement | null>
  /** The caret moved by keyboard (glide to it), or a re-centre was asked for (`instant`: jump to it). */
  onCaretMove?: (how: { instant: boolean }) => void
  /** Set to a function that re-centres on the textarea's caret now, for a caret that was not just typed. */
  recentreRef?: Ref<() => void>
}

// The HTML attribute that turns off inline word predictions (WebKit has it). React passes it through but has no type.
declare module 'react' {
  interface TextareaHTMLAttributes<T> {
    writingsuggestions?: 'true' | 'false'
  }
}

// The plain textarea, exactly as the write page had it before focus existed.
const PLAIN = 'w-full flex-1 resize-none bg-transparent pb-32 text-(length:--text-writing) leading-relaxed outline-none'

// Everything that decides where a glyph lands. Both layers take this one string so they cannot drift:
// if the mirror wraps a line differently from the textarea, the visible text doubles or shifts.
const METRICS = 'w-full pb-32 text-(length:--text-writing) leading-relaxed whitespace-pre-wrap break-words [tab-size:8]'

export function WritingSurface({
  value,
  onChange,
  onBlur,
  onKeyDown,
  prefs,
  textareaRef,
  caretRef,
  onCaretMove,
  recentreRef,
}: Props) {
  const [sel, setSel] = useState({ start: 0, end: 0 })
  const caretMoved = useRef<'smooth' | 'instant' | null>(null)
  // Report a caret move only once the mirror has re-rendered, so the marker is already in place.
  useLayoutEffect(() => {
    const how = caretMoved.current
    if (!how) return
    caretMoved.current = null
    onCaretMove?.({ instant: how === 'instant' })
  })
  // Every kind of focus centres the typing line, which needs the mirror to measure where the caret is.
  const layered = isCentred(prefs)
  const dims = dimUnit(prefs) !== null

  // The plain textarea has no selection handlers, so pick up where the caret already is when the layers appear.
  useLayoutEffect(() => {
    const box = textareaRef.current
    if (layered && box) setSel({ start: box.selectionStart, end: box.selectionEnd })
  }, [layered, textareaRef])

  // Pick up the textarea's caret and report it as moved, instantly. Always a fresh object, so this commits a render.
  useImperativeHandle(
    recentreRef,
    () => () => {
      const box = textareaRef.current
      if (!layered || !box) return
      caretMoved.current = 'instant'
      setSel({ start: box.selectionStart, end: box.selectionEnd })
    },
    [layered, textareaRef],
  )

  const track = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    const { selectionStart, selectionEnd } = e.currentTarget
    setSel((prev) => (prev.start === selectionStart && prev.end === selectionEnd ? prev : { start: selectionStart, end: selectionEnd }))
  }
  // Keyboard input and navigation only: a pointer selection must not scroll the page under the mouse.
  // Always a fresh object, so this commits a render and the flag is spent now, never on a later pointer selection.
  const trackAndMove = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    if (caretMoved.current !== 'instant') caretMoved.current = 'smooth'
    setSel({ start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd })
  }

  // The selection when the last key went down here, or after that key's input; null when no key is down.
  // A keyup scrolls only if the key moved the selection: Shift, Cmd or Cmd+C must not pull a reader back to the caret,
  // and a typed character, already scrolled on input, is not scrolled a second time.
  const keySel = useRef<{ start: number; end: number } | null>(null)
  const snapshot = (box: HTMLTextAreaElement) => ({ start: box.selectionStart, end: box.selectionEnd })
  const keyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    keySel.current = snapshot(e.currentTarget)
    onKeyDown(e)
  }
  const input = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    trackAndMove(e)
    if (keySel.current) keySel.current = snapshot(e.currentTarget)
  }
  const keyUp = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const before = keySel.current
    keySel.current = null
    const now = snapshot(e.currentTarget)
    if (before && (before.start !== now.start || before.end !== now.end)) trackAndMove(e)
    else track(e)
  }

  // One tree in every mode, so toggling never remounts the textarea (that would lose its caret and undo history).
  // With focus off the wrapper is `contents`: no box, and the textarea lays out exactly as it always has.
  return (
    <div className={layered ? 'relative w-full flex-1' : 'contents'}>
      {layered && <Mirror value={value} sel={sel} prefs={prefs} caretRef={caretRef} />}
      <textarea
        ref={textareaRef}
        aria-label="Write"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        onKeyDown={keyDown}
        onSelect={layered ? track : undefined}
        onKeyUp={layered ? keyUp : undefined}
        onInput={layered ? input : undefined}
        // iOS draws the rest of a predicted word inside the textarea, but not in its value, so the mirror can't show
        // it: the textarea wrapped a line the mirror didn't, and the caret sat a line below the visible text.
        writingsuggestions={layered ? 'false' : undefined}
        className={
          layered
            ? `${METRICS} absolute inset-0 h-full resize-none overflow-hidden bg-transparent outline-none ${
                dims ? 'text-transparent caret-fg' : ''
              }`
            : PLAIN
        }
      />
    </div>
  )
}

function Mirror({
  value,
  sel,
  prefs,
  caretRef,
}: {
  value: string
  sel: { start: number; end: number }
  prefs: WritingPrefs
  caretRef: RefObject<HTMLSpanElement | null>
}) {
  const unit = dimUnit(prefs)
  const len = value.length
  const selStart = Math.min(sel.start, len)
  const selEnd = Math.min(sel.end, len)
  // Typewriter dims nothing: the mirror is invisible and only measures where the caret is.
  const span = unit ? focusSpan(value, selStart, selEnd, unit) : null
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

  // Pixel: the whole mirror is drawn through a mosaic, so the few clear characters go on a second, unfiltered copy
  // laid exactly over it, and are left out of the pixelated one.
  if (unit === 'pixel') {
    return (
      <>
        <div data-testid="mirror" aria-hidden="true" className={`${METRICS} text-fg`} style={{ filter: `url(#${PIXEL_ID})` }}>
          {before}
          <span data-active className="text-transparent">
            {inside}
          </span>
          {after}
          {'\u200B'}
        </div>
        <div data-testid="mirror-clear" aria-hidden="true" className={`${METRICS} pointer-events-none absolute inset-0 text-transparent`}>
          {value.slice(0, activeStart)}
          <span className="text-fg">{value.slice(activeStart, activeEnd)}</span>
          {value.slice(activeEnd)}
          {'\u200B'}
        </div>
        <PixelFilter />
      </>
    )
  }

  return (
    <div data-testid="mirror" aria-hidden="true" className={`${METRICS} ${unit ? 'text-dim' : 'invisible'}`}>
      {before}
      {span && (
        <span data-active className="text-fg">
          {inside}
        </span>
      )}
      {after}
      {/* Zero-width space: a trailing newline still makes a line, as it does in the textarea. */}
      {'\u200B'}
    </div>
  )
}

const PIXEL_ID = 'ts-pixelate'

/**
 * A mosaic: the text is blurred, sampled once per block and each sample spread over its block. Blurring first means a
 * thin stroke still lands in its block's sample instead of falling between two. The block is sized to the text, so a
 * letter is never sharper or blurrier at one text size than another.
 */
function PixelFilter() {
  const ref = useRef<SVGSVGElement>(null)
  const [block, setBlock] = useState(10)
  // Half the text size: about one block per letter, too coarse to read but the words still show where they break.
  // The text size can change without a resize (the settings slider), so measure again whenever the mirror redraws.
  const measure = useCallback(() => {
    const el = ref.current
    if (el) setBlock(Math.max(4, Math.round(parseFloat(getComputedStyle(el).fontSize) * 0.5)))
  }, [])
  useLayoutEffect(measure)
  useEffect(() => {
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure])
  const mid = Math.floor(block / 2)
  return (
    <svg ref={ref} aria-hidden="true" className="pointer-events-none absolute h-0 w-0 text-(length:--text-writing)">
      <filter id={PIXEL_ID} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation={block / 3} />
        {/* The blur thins the ink out: bring it back up so the blocks read as solid, not as a faint haze. */}
        <feComponentTransfer result="blurred">
          <feFuncA type="linear" slope="2.5" />
        </feComponentTransfer>
        <feFlood x={mid - 1} y={mid - 1} width="2" height="2" />
        <feComposite width={block} height={block} />
        <feTile result="grid" />
        <feComposite in="blurred" in2="grid" operator="in" />
        <feMorphology operator="dilate" radius={mid} />
      </filter>
    </svg>
  )
}
