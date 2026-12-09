import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { DoneScreen } from '../components/DoneScreen'
import { FontSwitch } from '../components/FontSwitch'
import { PromptControls, PromptText } from '../components/PromptBar'
import { ThemeToggle } from '../components/ThemeToggle'
import { SettingsPanel, SettingsSheet, WritingToggles } from '../components/WritingSettings'
import { WritingSurface } from '../components/WritingSurface'
import { Vignette } from '../components/Vignette'
import type { Entry } from '../db/db'
import { discardIfEmpty, getEntry, newDraft, requestPersistence, saveEntry } from '../db/entries'
import { createActiveTimer } from '../lib/activeTime'
import type { DoneStats } from '../lib/doneCopy'
import { isCentred, useFont, useIdleDim, useTextSize, useWordCountShown, useWritingPrefs } from '../lib/prefs'
import { PHONE_TYPEWRITER_LINE, scrollCaretToLine, TYPEWRITER_LINE } from '../lib/typewriter'
import { MOUSE_QUERY, useMediaQuery, WIDE_QUERY } from '../lib/useMediaQuery'
import { isWhitespaceAppend, resumeStamp } from '../lib/resumeStamp'
import { countWords } from '../lib/words'
import { HoverUnderline } from '../components/HoverUnderline'

export const SAVE_DELAY_MS = 400
export const FADE_RETURN_MS = 1500
/** How long with no typing, moving or scrolling before the screen dims down to the cursor. */
export const IDLE_MS = 10_000
/** Anything that means someone is still here. */
const ACTIVITY_EVENTS = ['keydown', 'input', 'mousemove', 'pointerdown', 'wheel', 'touchstart', 'scroll'] as const
/** How long the visible area must hold still before a keyboard counts as opened or closed. */
export const KEYBOARD_SETTLE_MS = 150
/** A smaller change in the visible area is a keyboard's suggestion bar, not the keyboard. */
export const KEYBOARD_MIN_CHANGE = 80
const SAVE_FAILED = "Couldn't save. Copy your text somewhere safe."

type Loaded = { id: string } & (
  | { status: 'missing' }
  | { status: 'ready'; entry: Entry; isNew: boolean; storageFailed?: boolean }
)

export function WritePage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const mode = params.get('mode')
  // Set by the start page's prompt of the day; otherwise a prompted entry gets a random one.
  const promptId = params.get('prompt') ?? undefined
  const location = useLocation()
  const navigate = useNavigate()
  // Typed on the desktop start screen: a brand-new id (a fresh randomUUID) that begins with those characters.
  // Nothing to look up, so the canvas mounts and takes focus in the same commit as the navigation, and the
  // keystrokes that follow land in it instead of on the page while the database answers.
  const [seeded] = useState<Loaded | null>(() => {
    const text = (location.state as { text?: unknown } | null)?.text
    if (typeof text !== 'string' || text === '' || (mode !== 'free' && mode !== 'prompted')) return null
    return { id, status: 'ready', entry: { ...newDraft(mode, Date.now(), id, Math.random, promptId), text }, isNew: true }
  })
  const [loaded, setLoaded] = useState<Loaded | null>(seeded)

  // Hand the start text over once. A reload or Back keeps a history entry's state, and must open what was saved.
  useEffect(() => {
    if (seeded) navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on mount only
  }, [])

  useEffect(() => {
    if (seeded?.id === id) return
    let cancelled = false
    getEntry(id).then(
      (existing) => {
        if (cancelled) return
        if (existing) {
          setLoaded(
            existing.deletedAt === undefined ? { id, status: 'ready', entry: existing, isNew: false } : { id, status: 'missing' },
          )
        } else if (mode === 'free' || mode === 'prompted') {
          setLoaded({ id, status: 'ready', entry: newDraft(mode, Date.now(), id, Math.random, promptId), isNew: true })
        } else {
          setLoaded({ id, status: 'missing' })
        }
      },
      () => {
        // The database can't be read (blocked storage). Let them type anyway, and say it won't be saved.
        if (cancelled) return
        const draft = newDraft(mode === 'prompted' ? 'prompted' : 'free', Date.now(), id, Math.random, promptId)
        setLoaded({ id, status: 'ready', entry: draft, isNew: true, storageFailed: true })
      },
    )
    return () => {
      cancelled = true
    }
  }, [id, mode, promptId, seeded])

  // Ignore a result that belongs to a previous id while the new one loads.
  const current = loaded?.id === id ? loaded : null
  if (current?.status === 'missing') return <Navigate to="/" replace />
  return (
    <main className="min-h-dvh">
      <h1 className="sr-only">Write</h1>
      {current?.status === 'ready' && (
        <Editor key={id} initial={current.entry} isNew={current.isNew} storageFailed={current.storageFailed ?? false} />
      )}
    </main>
  )
}

type EditorProps = { initial: Entry; isNew: boolean; storageFailed: boolean }

function Editor({ initial, isNew: openedAsNew, storageFailed }: EditorProps) {
  const navigate = useNavigate()
  const navigateRef = useRef(navigate)
  const [saveFailed, setSaveFailed] = useState(storageFailed)
  const [entry, setEntry] = useState(initial)
  const [done, setDone] = useState<DoneStats | null>(null)
  const [faded, setFaded] = useState(false)
  const [keyboardInset, setKeyboardInset] = useState(0)
  // How far down the layout the visible area starts: iOS slides it down while the keyboard is open.
  const [viewTop, setViewTop] = useState(0)
  const [keyboardHeight, setKeyboardHeight] = useState(0)
  const wide = useMediaQuery(WIDE_QUERY)
  const hideUntilMouse = useMediaQuery(MOUSE_QUERY) && wide
  const [prefs] = useWritingPrefs()
  const font = useFont()
  const textSize = useTextSize()
  const showWordCount = useWordCountShown()
  const centred = isCentred(prefs)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [promptMenuOpen, setPromptMenuOpen] = useState(false)
  const idleDim = useIdleDim()
  const [idle, setIdle] = useState(false)

  const entryRef = useRef(initial)
  const dirty = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const fadeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const caret = useRef<HTMLSpanElement>(null)
  // Where the caret's line sat in the text at the last typewriter scroll, measured inside the text so scrolling
  // never changes it. Typing along a line keeps it, so nothing scrolls: on a phone a scroll per keystroke fought
  // iOS's own nudge to keep the caret in view, and the page jittered with every key.
  const scrolledCaretTop = useRef<number | null>(null)
  const recentre = useRef<() => void>(null)
  // The selection the text had when the settings opened, given back when they close.
  const savedSelection = useRef({ start: 0, end: 0 })
  // Per-session baseline for the Done screen; reset by "Keep typing".
  // A new entry starts from nothing, even one that opens with the characters typed on the start screen.
  const session = useRef({ isNew: openedAsNew, startWords: openedAsNew ? 0 : countWords(initial.text), timer: createActiveTimer() })
  // The stored version this tab last saw (null: no row yet). Guards against overwriting newer text from another tab.
  const known = useRef<number | null>(openedAsNew ? null : initial.updatedAt)
  // When the text last changed, for the time line that starts a part typed after a gap. A new entry starts now.
  const lastChange = useRef(openedAsNew ? Date.now() : (initial.editedAt ?? initial.updatedAt))
  // A time line waiting for an IME composition to end: changing the text mid-composition breaks it.
  const pendingStamp = useRef<{ at: number; stamp: string } | null>(null)
  const composing = useRef(false)

  const saveQueue = useRef<Promise<boolean>>(Promise.resolve(true))
  // A refresh or a move that finishes after the editor has gone must not navigate or set state.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  /**
   * Saves pending changes. Saves run one after another so each sees the version the previous one wrote.
   * Resolves false if the save failed (it is retried on the next trigger).
   */
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(saveTimer.current)
    saveQueue.current = saveQueue.current.then(saveNow)
    return saveQueue.current
  }, [])

  async function saveNow(): Promise<boolean> {
    if (!dirty.current) return true
    dirty.current = false
    const now = Date.now()
    const attempted = entryRef.current
    try {
      const result = await saveEntry(attempted, now, known.current)
      if (result === 'saved') known.current = now
      if (result === 'conflict') {
        // Another tab changed this entry. Keep both: this tab's text continues as a new entry.
        // From what was sent; typing since then (dirty) only adds to it.
        const base = dirty.current ? entryRef.current : attempted
        const copy: Entry = { ...base, id: crypto.randomUUID(), createdAt: now, finishedAt: undefined }
        await saveEntry(copy, now, null)
        entryRef.current = copy
        known.current = now
        navigateRef.current(`/write/${copy.id}`, { replace: true })
      }
      setSaveFailed(false)
      return true
    } catch {
      dirty.current = true
      setSaveFailed(true)
      return false
    }
  }

  // Pick up newer text saved elsewhere (another tab, an import) when this tab comes back.
  // Runs after any save in flight, so it never swaps the text out from under one.
  const refresh = useCallback((): Promise<void> => {
    saveQueue.current = saveQueue.current.then(refreshNow)
    return saveQueue.current.then(() => undefined)
  }, [])

  // Never rejects: a step that threw would leave the queue rejected, and every later save would be skipped.
  async function refreshNow(): Promise<boolean> {
    try {
      if (dirty.current || known.current === null) return true
      const fresh = await getEntry(entryRef.current.id)
      if (!fresh || dirty.current || !mounted.current) return true
      if (fresh.deletedAt !== undefined) {
        navigateRef.current('/', { replace: true })
      } else if (fresh.updatedAt > known.current) {
        entryRef.current = fresh
        known.current = fresh.updatedAt
        lastChange.current = fresh.editedAt ?? fresh.updatedAt
        setEntry(fresh)
        session.current = { isNew: false, startWords: countWords(fresh.text), timer: createActiveTimer() }
      }
    } catch {
      // Couldn't read it: the text on screen stays as it is.
    }
    return true
  }

  // A sync round kept both texts: the other device's took this id, and this device's carries on under a new one.
  // The editor goes with this device's text, so what they were writing stays on screen. Queued like a save.
  const follow = useCallback((moved: Record<string, string>): Promise<void> => {
    saveQueue.current = saveQueue.current.then(() => followNow(moved))
    return saveQueue.current.then(() => undefined)
  }, [])

  async function followNow(moved: Record<string, string>): Promise<boolean> {
    try {
      const to = moved[entryRef.current.id]
      if (!to || !mounted.current) return true
      const copy = await getEntry(to)
      if (!copy || !mounted.current) return true
      // Typing since the round read the entry goes with it, saved into the copy before the editor reopens there.
      entryRef.current = dirty.current ? { ...entryRef.current, id: to } : copy
      known.current = copy.updatedAt
      if (!(await saveNow())) return false
      if (mounted.current) navigateRef.current(`/write/${to}`, { replace: true })
    } catch {
      // Couldn't read the copy: stay put. Nothing is lost, it is all in the database.
    }
    return true
  }

  const update = useCallback(
    (patch: Partial<Entry>) => {
      entryRef.current = { ...entryRef.current, ...patch }
      setEntry(entryRef.current)
      dirty.current = true
      clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => void flush(), SAVE_DELAY_MS)
    },
    [flush],
  )

  // An entry that opens with text already in it (typed on the start screen) is unsaved.
  useEffect(() => {
    if (openedAsNew && initial.text !== '') update({ text: initial.text })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on mount only
  }, [])

  // Once something is saved, ask the browser to keep it (Safari can clear a site's data after 7 days unvisited).
  // Asked on the way out, never on a save while typing: some browsers answer with a permission prompt.
  const keepSaved = useCallback(() => {
    if (known.current !== null) void requestPersistence()
  }, [])

  // Save on leaving (tab hidden, window blurred, page closed, canvas unmounted); refresh on coming back.
  useEffect(() => {
    const onHide = () => void flush()
    const onLeave = () => void flush().then(keepSaved)
    const onShow = () => void refresh()
    const onVisibility = () => void (document.visibilityState === 'hidden' ? onLeave() : refresh())
    // A sync round wrote entries here: follow the open one if its text moved, otherwise pick it up if it is among
    // them (refresh skips unsaved typing).
    const onSynced = (e: Event) => {
      const detail = (e as CustomEvent<{ ids?: string[]; moved?: Record<string, string> }>).detail
      if (detail?.moved?.[entryRef.current.id]) void follow(detail.moved)
      else if (detail?.ids?.includes(entryRef.current.id)) void refresh()
    }
    window.addEventListener('ts:synced', onSynced)
    window.addEventListener('pagehide', onLeave)
    window.addEventListener('blur', onHide)
    window.addEventListener('focus', onShow)
    window.addEventListener('pageshow', onShow)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('ts:synced', onSynced)
      window.removeEventListener('pagehide', onLeave)
      window.removeEventListener('blur', onHide)
      window.removeEventListener('focus', onShow)
      window.removeEventListener('pageshow', onShow)
      document.removeEventListener('visibilitychange', onVisibility)
      const id = entryRef.current.id
      void flush()
        .then(keepSaved)
        .then(() => discardIfEmpty(id))
    }
  }, [flush, refresh, follow, keepSaved])

  // Controls come back on mouse move.
  useEffect(() => {
    const show = () => setFaded(false)
    window.addEventListener('mousemove', show)
    return () => {
      window.removeEventListener('mousemove', show)
      clearTimeout(fadeTimer.current)
    }
  }, [])

  // After a while with nobody typing or moving, dim the screen down to the cursor. Never over open settings or the
  // prompt menu: someone reading them is still here. Any sign of life brings the page straight back.
  const canIdle = idleDim && !settingsOpen && !promptMenuOpen && !done
  useEffect(() => {
    if (!canIdle) return
    let timer = setTimeout(() => setIdle(true), IDLE_MS)
    const wake = () => {
      setIdle(false)
      clearTimeout(timer)
      timer = setTimeout(() => setIdle(true), IDLE_MS)
    }
    const opts = { capture: true, passive: true }
    ACTIVITY_EVENTS.forEach((type) => window.addEventListener(type, wake, opts))
    return () => {
      clearTimeout(timer)
      ACTIVITY_EVENTS.forEach((type) => window.removeEventListener(type, wake, opts))
      setIdle(false)
    }
  }, [canIdle])

  // Keep the Done button above an on-screen keyboard, and the top bar at the top of what is visible.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const onResize = () => {
      // Below zero is the page stretched past its top (a pull to refresh), not a keyboard: no lift for that.
      const offsetTop = Math.max(0, vv.offsetTop)
      setKeyboardInset(Math.max(0, window.innerHeight - (vv.height + offsetTop)))
      setViewTop(offsetTop)
    }
    vv.addEventListener('resize', onResize)
    vv.addEventListener('scroll', onResize)
    return () => {
      vv.removeEventListener('resize', onResize)
      vv.removeEventListener('scroll', onResize)
    }
  }, [])

  // How tall the keyboard is, for the room below the text and the re-centring. Not the inset above: that follows the
  // visual viewport's scroll position, and a scroll that resized the page and scrolled again would loop, so the page
  // bounced. Only a resize counts here, and only once it settles, not every step of the keyboard sliding in.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const onResize = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        const height = Math.max(0, Math.round(window.innerHeight - vv.height))
        // A suggestion bar showing or hiding over the keys is not the keyboard opening or closing: no re-centring.
        // The room below the text already has more than enough to spare for it.
        setKeyboardHeight((prev) => (height !== 0 && Math.abs(height - prev) < KEYBOARD_MIN_CHANGE ? prev : height))
      }, KEYBOARD_SETTLE_MS)
    }
    vv.addEventListener('resize', onResize)
    return () => {
      clearTimeout(timer)
      vv.removeEventListener('resize', onResize)
    }
  }, [])

  // Focus with the cursor at the end whenever the canvas is shown, including after a switch between layouts.
  useLayoutEffect(() => {
    if (done) return
    const el = textarea.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [done, wide])

  // Centred, the caret's line belongs on the typewriter line from the start, not after the first keystroke.
  // Again whenever the line can have moved without typing: focus turned on, another font, another layout.
  // An on-screen keyboard opening or closing changes the visible area, so the line moves too. So does a new text size.
  useLayoutEffect(() => {
    if (!done && centred) recentre.current?.()
  }, [done, wide, centred, font, textSize, keyboardHeight])

  const onInput = (text: string) => {
    const now = Date.now()
    session.current.timer.tick(now)
    const prev = entryRef.current.text
    const stamp = resumeStamp(prev, text, textarea.current?.selectionEnd ?? text.length, lastChange.current, now)
    // Whitespace at the end doesn't start the next part's clock: the time line is still to come, above the first word.
    if (!isWhitespaceAppend(prev, text)) lastChange.current = now
    update({ text })
    if (stamp) {
      pendingStamp.current = { at: prev.length, stamp }
      // After React has committed this change, so the insert below edits the text it shows.
      if (!composing.current) queueMicrotask(insertPendingStamp)
    }
    setFaded(true)
    clearTimeout(fadeTimer.current)
    if (!hideUntilMouse) fadeTimer.current = setTimeout(() => setFaded(false), FADE_RETURN_MS)
  }

  // Inserts the waiting time line with the browser's own editing, so Ctrl/Cmd+Z can take it out again.
  function insertPendingStamp() {
    const pending = pendingStamp.current
    const el = textarea.current
    pendingStamp.current = null
    if (!pending || !el) return
    const cur = entryRef.current.text
    // A composition that was typed and then taken back again leaves nothing for the time line to stand above.
    if (cur.slice(pending.at).trim() === '') return
    // Only edit through the browser while the text has the keys: focusing it again would reopen a phone's keyboard.
    const focused = document.activeElement === el
    if (focused) el.setSelectionRange(pending.at, pending.at)
    // execCommand is deprecated but still the only way to change a textarea's value and keep its undo history.
    const inserted =
      focused && typeof document.execCommand === 'function' && document.execCommand('insertText', false, pending.stamp)
    if (!inserted) {
      update({ text: cur.slice(0, pending.at) + pending.stamp + cur.slice(pending.at) })
      // React writes the new value on its next commit; put the caret back at the end after it.
      if (focused) requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length))
    }
    if (focused) el.setSelectionRange(el.value.length, el.value.length)
  }

  // On the document, not the textarea: the textarea is remounted after the Done screen's Keep typing.
  useEffect(() => {
    const start = (e: Event) => {
      if (e.target === textarea.current) composing.current = true
    }
    const end = () => {
      composing.current = false
      if (pendingStamp.current) queueMicrotask(insertPendingStamp)
    }
    document.addEventListener('compositionstart', start)
    document.addEventListener('compositionend', end)
    return () => {
      document.removeEventListener('compositionstart', start)
      document.removeEventListener('compositionend', end)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- insertPendingStamp reads only refs
  }, [])

  const finish = async () => {
    const current = entryRef.current
    if (current.text.trim() === '') {
      await flush()
      await discardIfEmpty(current.id)
      navigate('/')
      return
    }
    const { isNew, startWords, timer } = session.current
    const totalWords = countWords(current.text)
    const elapsed = timer.elapsedMs()
    update({ activeMs: current.activeMs + elapsed, finishedAt: Date.now() })
    if (!(await flush())) return // the save-failed line is showing; stay on the canvas
    // Done is a natural moment to send: sync listens for this (and does nothing when it isn't set up).
    window.dispatchEvent(new Event('ts:done'))
    // Asked here rather than on a save while typing: some browsers show a permission prompt.
    void requestPersistence()
    setDone({ isNew, wordsAdded: Math.max(0, totalWords - startWords), totalWords, activeMs: elapsed })
  }

  const openSettings = () => {
    const el = textarea.current
    if (el) savedSelection.current = { start: el.selectionStart, end: el.selectionEnd }
    setSettingsOpen(true)
  }

  const closeSettings = useCallback((clickedOn?: unknown) => {
    setSettingsOpen(false)
    const el = textarea.current
    if (!el) return
    // A click into the text places the caret itself. Restoring the old caret and re-centring first would move the
    // text under the pointer, so the caret would land somewhere other than where they clicked.
    if (clickedOn instanceof Node && el.contains(clickedOn)) return
    // No browser scroll to bring the textarea into view: with focus off the page stays where they left it.
    el.focus({ preventScroll: true })
    el.setSelectionRange(savedSelection.current.start, savedSelection.current.end)
    // Whatever changed in the settings, the caret's line is back on the typewriter line.
    recentre.current?.()
  }, [])

  // A click on a bar toggle leaves the keys with the button. Give them back to the text with the caret where it was,
  // and no browser scroll (turning focus on centres the caret's line on its own).
  const refocusText = () => {
    const el = textarea.current
    if (!el) return
    const { selectionStart, selectionEnd } = el
    el.focus({ preventScroll: true })
    el.setSelectionRange(selectionStart, selectionEnd)
  }

  const keepTyping = () => {
    session.current = { isNew: false, startWords: countWords(entryRef.current.text), timer: createActiveTimer() }
    setDone(null)
  }

  if (done) return <DoneScreen stats={done} onKeepTyping={keepTyping} onBack={() => navigate('/')} />

  // Never fade the controls out from under open settings or the open prompt menu.
  const hidden = faded && !settingsOpen && !promptMenuOpen
  const fadeClass = `transition-opacity duration-500 ${!hidden ? 'opacity-100' : hideUntilMouse ? 'opacity-0' : 'opacity-10'}`
  // Focus (any kind) centres the typing line: room above and below, so the first and last lines can reach it.
  // Prompt and text move together. On a phone the line sits just below the middle of what is visible (the top padding
  // matches it, so the first line can reach it with the keyboard closed).
  const columnPadding = !centred ? '' : wide ? 'pt-[45dvh] pb-[55dvh]' : 'pt-[53dvh] pb-[70dvh]'
  const typewriterLine = wide ? TYPEWRITER_LINE : PHONE_TYPEWRITER_LINE
  const onPromptChange = (patch: Partial<Entry>) => {
    update(patch)
    textarea.current?.focus()
  }
  // Closing the prompt menu gives the keys back to the text, as a bar toggle does.
  const onPromptMenu = (open: boolean) => {
    setPromptMenuOpen(open)
    if (!open) refocusText()
  }
  const saveFailedLine = saveFailed && (
    <p role="alert" className="pb-3 text-sm">
      {SAVE_FAILED}
    </p>
  )
  const writingArea = (
    <WritingSurface
      value={entry.text}
      onChange={onInput}
      onBlur={() => {
        setFaded(false)
        void flush()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault()
          void finish()
        }
      }}
      prefs={prefs}
      textareaRef={textarea}
      caretRef={caret}
      onCaretMove={(how) => {
        const el = caret.current
        if (!centred || !el) return
        if (!how.instant && el.offsetTop === scrolledCaretTop.current) return
        scrolledCaretTop.current = el.offsetTop
        scrollCaretToLine(el, { ...how, line: typewriterLine })
      }}
      recentreRef={recentre}
    />
  )
  const vignette = <Vignette caretRef={caret} trail={prefs.focus === 'trail'} idle={idle && canIdle} />
  // Leaving saves on the way out, as any navigation does; an empty entry is dropped.
  const historyLink = (
    <Link to="/history" className="group/underline hover:text-fg">
      <HoverUnderline>History</HoverUnderline>
    </Link>
  )
  const doneButton = (
    <button type="button" onClick={() => void finish()} className="group/underline text-muted hover:text-fg">
      <HoverUnderline>Done</HoverUnderline>
    </button>
  )

  const words = countWords(entry.text)
  // Plain text, not a live region: a screen reader announcing every new word would be its own distraction.
  const wordCount = showWordCount && (
    <span className="text-sm tabular-nums">
      {words} {words === 1 ? 'word' : 'words'}
    </span>
  )

  const settingsButton = (
    <button
      type="button"
      aria-label="Writing settings"
      aria-expanded={settingsOpen}
      // The panel closes on any mousedown outside it. Keep this button's mousedown from reaching it,
      // so a click here toggles the panel shut instead of closing and reopening it.
      onMouseDown={(e) => e.stopPropagation()}
      onClick={() => (settingsOpen ? closeSettings() : openSettings())}
      className="group/underline hover:text-fg"
    >
      <HoverUnderline>Aa</HoverUnderline>
    </button>
  )

  if (wide) {
    // Like iA Writer on the desktop: one quiet bar along the window's top edge, the text column alone in the middle.
    return (
      <>
        <header
          data-testid="controls"
          data-faded={hidden}
          className={`text-muted fixed inset-x-0 top-0 z-10 flex items-baseline justify-between gap-6 px-6 py-5 ${fadeClass}`}
        >
          <div className="flex items-baseline gap-6">
            <FontSwitch />
            <WritingToggles onToggle={refocusText} />
            {/* The settings panel opens under the button that opened it. */}
            <span className="relative text-sm">
              {settingsButton}
              {settingsOpen && <SettingsPanel onClose={closeSettings} />}
            </span>
            <ThemeToggle />
          </div>
          <div className="flex items-baseline gap-8">
            {wordCount}
            <PromptControls entry={entry} onChange={onPromptChange} onOpenChange={onPromptMenu} />
            <span className="text-sm">{historyLink}</span>
            <span className="text-sm">{doneButton}</span>
          </div>
        </header>
        <div className={`mx-auto flex min-h-dvh max-w-[66ch] flex-col px-6 ${columnPadding || 'pt-20'}`}>
          <PromptText entry={entry} onChange={onPromptChange} className="pb-6" />
          {saveFailedLine}
          {writingArea}
        </div>
        {vignette}
      </>
    )
  }

  return (
    <div
      className={`mx-auto flex min-h-dvh max-w-[66ch] flex-col px-6 ${columnPadding || 'pt-16'}`}
      // A phone keyboard covers the page without shrinking it (dvh ignores it), so the room below the text grows by
      // the keyboard's height. Without it the page cannot scroll far enough and the line sits low, on the footer.
      style={centred && keyboardHeight > 0 ? { paddingBottom: `calc(70dvh + ${keyboardHeight}px)` } : undefined}
    >
      {/* Pinned to the top of what is visible, so "Nudge me" stays in reach above the keyboard. */}
      <header
        data-testid="controls"
        data-faded={hidden}
        className={`text-muted fixed inset-x-0 z-10 mx-auto flex min-h-14 max-w-[66ch] items-center justify-end px-6 py-4 ${fadeClass}`}
        style={{ top: viewTop }}
      >
        <PromptControls entry={entry} onChange={onPromptChange} onOpenChange={onPromptMenu} />
      </header>
      <PromptText entry={entry} onChange={onPromptChange} className="pb-6" />
      {saveFailedLine}
      {writingArea}
      <footer
        data-faded={hidden}
        className={`text-muted fixed inset-x-0 mx-auto flex max-w-[66ch] items-baseline justify-between px-6 ${fadeClass}`}
        style={{ bottom: `calc(1.5rem + ${keyboardInset}px)` }}
      >
        <div className="flex items-baseline gap-6">
          {settingsButton}
          <ThemeToggle />
        </div>
        <div className="flex items-baseline gap-6">
          {wordCount}
          {historyLink}
          {doneButton}
        </div>
      </footer>
      {vignette}
      {settingsOpen && <SettingsSheet onClose={closeSettings} />}
    </div>
  )
}
