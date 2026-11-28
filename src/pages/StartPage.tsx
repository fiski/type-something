import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import type { EntryMode } from '../db/db'
import { latestUnfinished } from '../db/entries'
import { HoverUnderline } from '../components/HoverUnderline'
import { useMediaQuery, WIDE_QUERY } from '../lib/useMediaQuery'
import { firstLine } from '../lib/words'

export function StartPage() {
  const navigate = useNavigate()
  const unfinished = useLiveQuery(latestUnfinished)
  const wide = useMediaQuery(WIDE_QUERY)
  const composing = useRef(false)
  const started = useRef(false)
  // The bar shows the box is ready for keys: only while it has focus and nothing is being typed into it yet.
  const [ready, setReady] = useState(false)
  // Hand what was typed to a new free entry, once, however the browser orders its composition and input events.
  const startWith = (text: string) => {
    if (started.current || text === '') return
    started.current = true
    navigate(`/write/${crypto.randomUUID()}?mode=free`, { state: { text } })
  }
  const start = (mode: EntryMode) => navigate(`/write/${crypto.randomUUID()}?mode=${mode}`)

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-12 px-6 py-16">
      <h1 className="sr-only">type something</h1>
      <div className="flex flex-col items-start gap-5 text-2xl sm:text-3xl">
        {wide ? (
          <div className="relative w-full">
            {ready && (
              <span
                aria-hidden
                className="bg-fg animate-caret-blink pointer-events-none absolute top-1/2 left-0 h-[1.1em] w-[2px] -translate-y-1/2"
              />
            )}
            <textarea
              autoFocus
              onFocus={() => setReady(true)}
              onBlur={() => setReady(false)}
              rows={1}
              aria-label="Just start typing something"
              placeholder="Just start typing something"
              // Uncontrolled: a controlled empty value would be put back mid-composition and break an IME.
              onCompositionStart={() => {
                composing.current = true
                setReady(false)
              }}
              onChange={(e) => {
                if (composing.current || (e.nativeEvent as InputEvent).isComposing) return
                startWith(e.target.value)
              }}
              onCompositionEnd={(e) => {
                composing.current = false
                startWith(e.currentTarget.value)
              }}
              className={`placeholder:text-muted block w-full resize-none bg-transparent whitespace-nowrap outline-none ${
                ready ? 'caret-transparent' : ''
              }`}
            />
          </div>
        ) : (
          <button type="button" onClick={() => start('free')} className="group/underline text-left hover:opacity-60">
            <HoverUnderline>Just type something</HoverUnderline>
          </button>
        )}
        <button
          type="button"
          onClick={() => start('prompted')}
          className="group/underline text-left transition-[opacity,transform] hover:opacity-60"
        >
          <HoverUnderline>Give me something to type about</HoverUnderline>
        </button>
      </div>
      <nav className="text-muted flex flex-col items-start gap-3">
        {unfinished && (
          <Link to={`/write/${unfinished.id}`} className="group/underline hover:text-fg">
            <HoverUnderline>Continue: "{firstLine(unfinished.text)}"</HoverUnderline>
          </Link>
        )}
        <Link to="/history" className="group/underline hover:text-fg">
          <HoverUnderline>History</HoverUnderline>
        </Link>
      </nav>
    </main>
  )
}
