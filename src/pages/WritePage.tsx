import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { FontSwitch } from '../components/FontSwitch'
import { PromptBar } from '../components/PromptBar'
import type { Entry } from '../db/db'
import { discardIfEmpty, getEntry, newDraft, saveEntry } from '../db/entries'
import { createActiveTimer } from '../lib/activeTime'
import { doneCopy, type DoneStats } from '../lib/doneCopy'
import { countWords } from '../lib/words'

export const SAVE_DELAY_MS = 400
export const FADE_RETURN_MS = 1500

type Loaded = { id: string } & ({ status: 'missing' } | { status: 'ready'; entry: Entry; isNew: boolean })

export function WritePage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const mode = params.get('mode')
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    let cancelled = false
    getEntry(id).then((existing) => {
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
    })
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
      {current?.status === 'ready' && <Editor key={id} initial={current.entry} isNew={current.isNew} />}
    </main>
  )
}

function Editor({ initial, isNew: openedAsNew }: { initial: Entry; isNew: boolean }) {
  const navigate = useNavigate()
  const [entry, setEntry] = useState(initial)
  const [done, setDone] = useState<DoneStats | null>(null)
  const [faded, setFaded] = useState(false)
  const [keyboardInset, setKeyboardInset] = useState(0)

  const entryRef = useRef(initial)
  const dirty = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const fadeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const textarea = useRef<HTMLTextAreaElement>(null)
  // Per-session baseline for the Done screen; reset by "Keep typing".
  const session = useRef({ isNew: openedAsNew, startWords: countWords(initial.text), timer: createActiveTimer() })

  const flush = useCallback(async () => {
    clearTimeout(saveTimer.current)
    if (!dirty.current) return
    dirty.current = false
    await saveEntry(entryRef.current)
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

  // Save on leaving: tab hidden, window blurred, page closed, or canvas unmounted.
  useEffect(() => {
    const onHide = () => void flush()
    const onVisibility = () => document.visibilityState === 'hidden' && void flush()
    window.addEventListener('pagehide', onHide)
    window.addEventListener('blur', onHide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('blur', onHide)
      document.removeEventListener('visibilitychange', onVisibility)
      const id = entryRef.current.id
      void flush().then(() => discardIfEmpty(id))
    }
  }, [flush])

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

  // Focus with the cursor at the end whenever the canvas is shown.
  useLayoutEffect(() => {
    if (done) return
    const el = textarea.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [done])

  const onInput = (text: string) => {
    session.current.timer.tick(Date.now())
    update({ text })
    setFaded(true)
    clearTimeout(fadeTimer.current)
    fadeTimer.current = setTimeout(() => setFaded(false), FADE_RETURN_MS)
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
    await flush()
    setDone({ isNew, wordsAdded: Math.max(0, totalWords - startWords), totalWords, activeMs: elapsed })
  }

  const keepTyping = () => {
    session.current = { isNew: false, startWords: countWords(entryRef.current.text), timer: createActiveTimer() }
    setDone(null)
  }

  if (done) {
    const copy = doneCopy(done)
    return (
      <section className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-6">
        <p className="text-2xl">{copy.headline}</p>
        {copy.total && <p className="text-muted">{copy.total}</p>}
        <div className="mt-6 flex gap-6">
          <button type="button" onClick={keepTyping}>
            Keep typing
          </button>
          <button type="button" onClick={() => navigate('/')}>
            Back to start
          </button>
        </div>
      </section>
    )
  }

  const fadeClass = `transition-opacity duration-500 ${faded ? 'opacity-10' : 'opacity-100'}`

  return (
    <div className="mx-auto flex min-h-dvh max-w-[66ch] flex-col px-6">
      <header data-testid="controls" data-faded={faded} className={`text-muted flex min-h-14 items-center gap-4 py-4 ${fadeClass}`}>
        <PromptBar
          entry={entry}
          onChange={(patch) => {
            update(patch)
            textarea.current?.focus()
          }}
        />
      </header>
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
      <footer
        data-faded={faded}
        className={`text-muted fixed inset-x-0 mx-auto flex max-w-[66ch] items-baseline justify-between px-6 ${fadeClass}`}
        style={{ bottom: `calc(1.5rem + ${keyboardInset}px)` }}
      >
        <FontSwitch />
        <button type="button" onClick={() => void finish()} className="text-muted hover:text-fg">
          Done
        </button>
      </footer>
    </div>
  )
}
