import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { DoneScreen } from '../components/DoneScreen'
import { FontSwitch } from '../components/FontSwitch'
import { PromptBar, PromptControls, PromptText } from '../components/PromptBar'
import type { Entry } from '../db/db'
import { discardIfEmpty, getEntry, newDraft, requestPersistence, saveEntry } from '../db/entries'
import { createActiveTimer } from '../lib/activeTime'
import type { DoneStats } from '../lib/doneCopy'
import { useMediaQuery } from '../lib/useMediaQuery'
import { countWords } from '../lib/words'

export const SAVE_DELAY_MS = 400
export const FADE_RETURN_MS = 1500
/** Larger than a phone: controls sit at the window edges, the column holds only the prompt and the text. */
export const WIDE_QUERY = '(min-width: 40rem)'
/** With a mouse, controls stay gone while typing until it moves (iA-style); without one they come back on a pause. */
export const MOUSE_QUERY = '(hover: hover) and (pointer: fine)'
const SAVE_FAILED = "Couldn't save. Copy your text somewhere safe."

type Loaded = { id: string } & (
  | { status: 'missing' }
  | { status: 'ready'; entry: Entry; isNew: boolean; storageFailed?: boolean }
)

export function WritePage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const mode = params.get('mode')
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    let cancelled = false
    getEntry(id).then(
      (existing) => {
      if (cancelled) return
      if (existing) {
        setLoaded(
          existing.deletedAt === undefined ? { id, status: 'ready', entry: existing, isNew: false } : { id, status: 'missing' },
        )
      } else if (mode === 'free' || mode === 'prompted') {
        setLoaded({ id, status: 'ready', entry: newDraft(mode, Date.now(), id), isNew: true })
      } else {
        setLoaded({ id, status: 'missing' })
      }
      },
      () => {
        // The database can't be read (blocked storage). Let them type anyway, and say it won't be saved.
        if (cancelled) return
        const draft = newDraft(mode === 'prompted' ? 'prompted' : 'free', Date.now(), id)
        setLoaded({ id, status: 'ready', entry: draft, isNew: true, storageFailed: true })
      },
    )
    return () => {
      cancelled = true
    }
  }, [id, mode])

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
  const wide = useMediaQuery(WIDE_QUERY)
  const hideUntilMouse = useMediaQuery(MOUSE_QUERY) && wide

  const entryRef = useRef(initial)
  const dirty = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const fadeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const textarea = useRef<HTMLTextAreaElement>(null)
  // Per-session baseline for the Done screen; reset by "Keep typing".
  const session = useRef({ isNew: openedAsNew, startWords: countWords(initial.text), timer: createActiveTimer() })
  // The stored version this tab last saw (null: no row yet). Guards against overwriting newer text from another tab.
  const known = useRef<number | null>(openedAsNew ? null : initial.updatedAt)

  const saveQueue = useRef<Promise<boolean>>(Promise.resolve(true))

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
    try {
      const result = await saveEntry(entryRef.current, now, known.current)
      if (result === 'saved') known.current = now
      if (result === 'conflict') {
        // Another tab changed this entry. Keep both: this tab's text continues as a new entry.
        const copy: Entry = { ...entryRef.current, id: crypto.randomUUID(), createdAt: now, finishedAt: undefined }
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
  const refresh = useCallback(async () => {
    if (dirty.current || known.current === null) return
    const fresh = await getEntry(entryRef.current.id).catch(() => undefined)
    if (!fresh || dirty.current) return
    if (fresh.deletedAt !== undefined) {
      navigateRef.current('/', { replace: true })
    } else if (fresh.updatedAt > known.current) {
      entryRef.current = fresh
      known.current = fresh.updatedAt
      setEntry(fresh)
      session.current = { isNew: false, startWords: countWords(fresh.text), timer: createActiveTimer() }
    }
  }, [])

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

  // Save on leaving (tab hidden, window blurred, page closed, canvas unmounted); refresh on coming back.
  useEffect(() => {
    const onHide = () => void flush()
    const onShow = () => void refresh()
    const onVisibility = () => void (document.visibilityState === 'hidden' ? flush() : refresh())
    window.addEventListener('pagehide', onHide)
    window.addEventListener('blur', onHide)
    window.addEventListener('focus', onShow)
    window.addEventListener('pageshow', onShow)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('blur', onHide)
      window.removeEventListener('focus', onShow)
      window.removeEventListener('pageshow', onShow)
      document.removeEventListener('visibilitychange', onVisibility)
      const id = entryRef.current.id
      void flush().then(() => discardIfEmpty(id))
    }
  }, [flush, refresh])

  // Controls come back on mouse move.
  useEffect(() => {
    const show = () => setFaded(false)
    window.addEventListener('mousemove', show)
    return () => {
      window.removeEventListener('mousemove', show)
      clearTimeout(fadeTimer.current)
    }
  }, [])

  // Keep the Done button above an on-screen keyboard.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const onResize = () => setKeyboardInset(Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)))
    vv.addEventListener('resize', onResize)
    vv.addEventListener('scroll', onResize)
    return () => {
      vv.removeEventListener('resize', onResize)
      vv.removeEventListener('scroll', onResize)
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

  const onInput = (text: string) => {
    session.current.timer.tick(Date.now())
    update({ text })
    setFaded(true)
    clearTimeout(fadeTimer.current)
    if (!hideUntilMouse) fadeTimer.current = setTimeout(() => setFaded(false), FADE_RETURN_MS)
  }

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
    // Asked here rather than on first save: some browsers show a permission prompt.
    void requestPersistence()
    setDone({ isNew, wordsAdded: Math.max(0, totalWords - startWords), totalWords, activeMs: elapsed })
  }

  const keepTyping = () => {
    session.current = { isNew: false, startWords: countWords(entryRef.current.text), timer: createActiveTimer() }
    setDone(null)
  }

  if (done) return <DoneScreen stats={done} onKeepTyping={keepTyping} onBack={() => navigate('/')} />

  const fadeClass = `transition-opacity duration-500 ${!faded ? 'opacity-100' : hideUntilMouse ? 'opacity-0' : 'opacity-10'}`
  const onPromptChange = (patch: Partial<Entry>) => {
    update(patch)
    textarea.current?.focus()
  }
  const saveFailedLine = saveFailed && (
    <p role="alert" className="pb-3 text-sm">
      {SAVE_FAILED}
    </p>
  )
  const writingArea = (
    <textarea
      ref={textarea}
      aria-label="Write"
      value={entry.text}
      onChange={(e) => onInput(e.target.value)}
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
      className="w-full flex-1 resize-none bg-transparent pb-32 text-xl leading-relaxed outline-none"
    />
  )
  const doneButton = (
    <button type="button" onClick={() => void finish()} className="text-muted hover:text-fg">
      Done
    </button>
  )

  if (wide) {
    // Like iA Writer on the desktop: one quiet bar along the window's top edge, the text column alone in the middle.
    return (
      <>
        <header
          data-testid="controls"
          data-faded={faded}
          className={`text-muted fixed inset-x-0 top-0 z-10 flex items-baseline justify-between gap-6 px-6 py-5 ${fadeClass}`}
        >
          <FontSwitch />
          <div className="flex items-baseline gap-8">
            <PromptControls entry={entry} onChange={onPromptChange} />
            <span className="text-sm">{doneButton}</span>
          </div>
        </header>
        <div className="mx-auto flex min-h-dvh max-w-[66ch] flex-col px-6 pt-20">
          <PromptText entry={entry} className="pb-6" />
          {saveFailedLine}
          {writingArea}
        </div>
      </>
    )
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-[66ch] flex-col px-6">
      <header data-testid="controls" data-faded={faded} className={`text-muted flex min-h-14 items-center gap-4 py-4 ${fadeClass}`}>
        <PromptBar entry={entry} onChange={onPromptChange} />
      </header>
      {saveFailedLine}
      {writingArea}
      <footer
        data-faded={faded}
        className={`text-muted fixed inset-x-0 mx-auto flex max-w-[66ch] items-baseline justify-between px-6 ${fadeClass}`}
        style={{ bottom: `calc(1.5rem + ${keyboardInset}px)` }}
      >
        <FontSwitch />
        {doneButton}
      </footer>
    </div>
  )
}
