import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import type { Entry, EntryMode } from '../db/db'
import { hasWriting, latestUnfinished, newDraft, requestPersistence, wroteToPromptSince } from '../db/entries'
import { FontSwitch } from '../components/FontSwitch'
import { HoverUnderline } from '../components/HoverUnderline'
import { PromptControls } from '../components/PromptBar'
import { ThemeToggle } from '../components/ThemeToggle'
import { SettingsPanel, WritingToggles } from '../components/WritingSettings'
import { MOUSE_QUERY, useMediaQuery, WIDE_QUERY } from '../lib/useMediaQuery'
import { firstLine } from '../lib/words'
import { promptOfTheDay } from '../prompts/prompts'

export function StartPage() {
  const navigate = useNavigate()
  const unfinished = useLiveQuery(latestUnfinished)
  // Today's prompt, fixed for this visit. Once something is written to it today, the line steps aside.
  const [today] = useState(() => {
    const now = new Date()
    return { prompt: promptOfTheDay(now), start: new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() }
  })
  const wroteToday = useLiveQuery(() => wroteToPromptSince(today.prompt.id, today.start), [today])
  const wide = useMediaQuery(WIDE_QUERY)
  // With a mouse, the same top bar as the write page: out of sight until the mouse moves, so the start stays empty.
  const withMouse = useMediaQuery(MOUSE_QUERY) && wide
  const [barShown, setBarShown] = useState(false)
  const composing = useRef(false)
  const started = useRef(false)
  const [focused, setFocused] = useState(false)
  const [composingNow, setComposingNow] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  // The slider in the settings panel takes focus while it is dragged; closing gives the keys back to the box.
  const closeSettings = useCallback(() => {
    setSettingsOpen(false)
    box.current?.focus()
  }, [])
  // The bar shows the box is ready for keys, until something is being typed into it. On a desktop it needs focus;
  // a phone cannot focus the box until it is tapped, so there the bar always invites that tap.
  const showBar = !composingNow && (focused || !wide)
  // The longer line does not fit a phone's width at this size.
  const label = wide ? 'Just start typing something' : 'Just type something'
  // Hand what was typed to a new free entry, once, however the browser orders its composition and input events.
  const startWith = (text: string) => {
    if (started.current || text === '') return
    started.current = true
    navigate(`/write/${crypto.randomUUID()}?mode=free`, { state: { text } })
  }
  const start = (mode: EntryMode) => navigate(`/write/${crypto.randomUUID()}?mode=${mode}`)
  // Nudge me works on an entry; here there is none yet, so it gets a blank one, never saved.
  // Picking a prompt from its menu starts a new prompted entry with that prompt.
  const [blank] = useState(() => newDraft('free'))
  const startWithPrompt = (patch: Partial<Entry>) => {
    if (!patch.promptId) return
    navigate(`/write/${crypto.randomUUID()}?mode=prompted&prompt=${encodeURIComponent(patch.promptId)}`)
  }

  // Coming back to the start with writing kept: ask the browser to keep it, before anyone starts a sentence.
  useEffect(() => {
    hasWriting().then(
      (any) => void (any && requestPersistence()),
      () => {},
    )
  }, [])

  useEffect(() => {
    if (!withMouse || barShown) return
    const show = () => setBarShown(true)
    window.addEventListener('mousemove', show)
    return () => window.removeEventListener('mousemove', show)
  }, [withMouse, barShown])

  // On a desktop the box keeps focus whatever is clicked, so a stray click never stops the next key landing in it.
  // Stopping the mousedown's default keeps focus where it is; the click itself still fires, so buttons and links work.
  useEffect(() => {
    if (!wide) return
    const keepFocus = (e: MouseEvent) => {
      if (e.target instanceof HTMLTextAreaElement) return
      // The settings panel's slider needs its mousedown to be dragged.
      if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return
      e.preventDefault()
    }
    window.addEventListener('mousedown', keepFocus)
    return () => window.removeEventListener('mousedown', keepFocus)
  }, [wide])

  return (
    <>
      {withMouse && (
        <header
          data-testid="controls"
          data-faded={!barShown}
          // Tabbing into it shows it too, for a keyboard without a mouse to move.
          className={`text-muted fixed inset-x-0 top-0 z-10 flex items-baseline gap-6 px-6 py-5 transition-opacity duration-500 focus-within:opacity-100 ${
            barShown ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          <FontSwitch />
          <WritingToggles />
          {/* The settings panel opens under the button that opened it. */}
          <span className="relative text-sm">
            <button
              type="button"
              aria-label="Writing settings"
              aria-expanded={settingsOpen}
              // The panel closes on any mousedown outside it. Keep this button's mousedown from reaching it,
              // so a click here toggles the panel shut instead of closing and reopening it.
              // That also keeps it from the page's keep-focus handler, so stop the focus move here: keys stay in the box.
              onMouseDown={(e) => {
                e.stopPropagation()
                e.preventDefault()
              }}
              onClick={() => (settingsOpen ? closeSettings() : setSettingsOpen(true))}
              className="group/underline hover:text-fg"
            >
              <HoverUnderline>Aa</HoverUnderline>
            </button>
            {settingsOpen && <SettingsPanel onClose={closeSettings} />}
          </span>
          <ThemeToggle />
          <div className="ml-auto flex items-baseline gap-8">
            {/* Closing the menu gives the keys back to the box. */}
            <PromptControls entry={blank} onChange={startWithPrompt} onOpenChange={(open) => !open && box.current?.focus()} />
            <Link to="/history" className="group/underline hover:text-fg text-sm">
              <HoverUnderline>History</HoverUnderline>
            </Link>
          </div>
        </header>
      )}
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-12 px-6 py-16">
        <h1 className="sr-only">scribodie</h1>
        <div className="flex flex-col items-start gap-5 text-2xl sm:text-3xl">
          <div className="relative w-full">
            {showBar && (
              <span
                aria-hidden
                className="bg-caret animate-caret-blink pointer-events-none absolute top-1/2 left-0 h-[1.1em] w-[2px] -translate-y-1/2"
              />
            )}
            <textarea
              ref={box}
              // A phone opens its keyboard only for a tap on the box itself, so there it waits for that tap.
              autoFocus={wide}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              rows={1}
              aria-label={label}
              placeholder={label}
              // Uncontrolled: a controlled empty value would be put back mid-composition and break an IME.
              onCompositionStart={() => {
                composing.current = true
                setComposingNow(true)
              }}
              onChange={(e) => {
                if (composing.current || (e.nativeEvent as InputEvent).isComposing) return
                startWith(e.target.value)
              }}
              onCompositionEnd={(e) => {
                composing.current = false
                setComposingNow(false)
                startWith(e.currentTarget.value)
              }}
              className={`placeholder:text-muted block w-full resize-none bg-transparent whitespace-nowrap outline-none ${
                showBar ? 'caret-transparent' : ''
              }`}
            />
          </div>
          <button
            type="button"
            onClick={() => start('prompted')}
            className="group/underline text-left transition-[opacity,transform] hover:opacity-60"
          >
            <HoverUnderline>Give me something to type about</HoverUnderline>
          </button>
        </div>
        <nav className="text-muted flex flex-col items-start gap-3">
          {wroteToday === false && (
            <Link
              to={`/write/${crypto.randomUUID()}?mode=prompted&prompt=${encodeURIComponent(today.prompt.id)}`}
              className="group/underline hover:text-fg text-left"
            >
              <HoverUnderline>Today: {today.prompt.text}</HoverUnderline>
            </Link>
          )}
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
    </>
  )
}
