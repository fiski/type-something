import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'

type Props = {
  /** The marker the mirror puts at the caret. Absent with focus off: the vignette then centres on the screen. */
  caretRef: RefObject<HTMLSpanElement | null>
  /** Trail's vignette, on all the time: only the last few characters stay clear. */
  trail: boolean
  /** Nobody has typed or moved for a while: the screen dims down to the cursor. */
  idle: boolean
}

// The screen fades towards its own background, so it dims in the light theme and the dark one alike.
const bg = (percent: number) => `color-mix(in srgb, var(--color-bg) ${percent}%, transparent)`

// A flat slit along the typing line, a little left of the caret over the characters just typed: about the last ten
// show, fading out behind, and the lines above and below are gone.
const TRAIL = `radial-gradient(ellipse 5em 1.1em at calc(var(--vx) - 1.5em) var(--vy), transparent 0, transparent 40%, ${bg(90)} 75%, ${bg(99)} 100%)`
const IDLE = `radial-gradient(circle at var(--vx) var(--vy), transparent 0, transparent 0.5em, ${bg(90)} 2.5em, ${bg(99)} 10em)`

/**
 * Overlays that dim the page around the cursor. They never take a click or a touch: the text under them stays
 * usable. While one shows, they follow the caret every frame, which also covers a smooth typewriter scroll.
 */
export function Vignette({ caretRef, trail, idle }: Props) {
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!trail && !idle) return
    let frame = 0
    const place = () => {
      const el = root.current
      const caret = caretRef.current
      if (el) {
        const r = caret?.getBoundingClientRect()
        el.style.setProperty('--vx', r ? `${r.left}px` : '50%')
        el.style.setProperty('--vy', r ? `${r.top + r.height / 2}px` : '50%')
      }
      frame = requestAnimationFrame(place)
    }
    place()
    return () => cancelAnimationFrame(frame)
  }, [trail, idle, caretRef])

  // The ems are the writing text's, so the clear patch around the cursor scales with the text size.
  return (
    <div ref={root} aria-hidden="true" className="pointer-events-none text-(length:--text-writing)">
      {trail && <div data-testid="trail-vignette" className="fixed inset-0 z-[5]" style={{ background: TRAIL }} />}
      <div
        data-testid="idle-vignette"
        data-shown={idle}
        // Slow to come in, so a pause to think isn't met with a jolt; gone at once when they're back.
        className={`fixed inset-0 z-20 transition-opacity ${idle ? 'opacity-100 duration-[2500ms] ease-in' : 'opacity-0 duration-200'}`}
        style={{ background: IDLE }}
      />
    </div>
  )
}
