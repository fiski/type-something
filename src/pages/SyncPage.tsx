import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link } from 'react-router'
import { HoverUnderline } from '../components/HoverUnderline'
import { relativeTime } from '../lib/dates'
import { ApiError, claimCode, codeStatus, createSpace, requestCode } from '../sync/api'
import { joinSpace, leaveSpace, syncNow } from '../sync/engine'
import { getSyncKey, useSyncStatus } from '../sync/state'

const POLL_MS = 3000
/** After the other device claims the code, give its first push time to land, then fetch what it sent. */
const AFTER_CLAIM_MS = 3000
const SYNCING = 'Syncing with your other devices.'
const RAN_OUT = 'That code ran out. Make a new one.'
const TOO_MANY = 'Too many tries. Wait a minute and try again.'

/** 32 random bytes, base64url without padding. */
function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

const formatCode = (code: string) => {
  const plain = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  return plain.length === 6 ? `${plain.slice(0, 3)}-${plain.slice(3)}` : plain
}

type View =
  | { name: 'home' }
  | { name: 'word' }
  | { name: 'enter' }
  | { name: 'code'; code: string; expired: boolean }
  | { name: 'switch'; key: string }
  | { name: 'stop' }

function Action({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="group/underline hover:text-muted">
      <HoverUnderline>{children}</HoverUnderline>
    </button>
  )
}

function Field({
  label,
  value,
  onChange,
  secret,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  secret?: boolean
}) {
  return (
    <label className="flex items-baseline gap-4">
      <span className="text-muted">{label}</span>
      <input
        autoFocus
        type={secret ? 'password' : 'text'}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="border-muted/40 focus:border-fg min-w-0 flex-1 border-b bg-transparent pb-1 outline-none"
      />
    </label>
  )
}

export function SyncPage() {
  const { key, lastSyncedAt, failing } = useSyncStatus()
  const [view, setView] = useState<View>({ name: 'home' })
  const [message, setMessage] = useState('')
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  const viewRef = useRef<HTMLDivElement>(null)
  const shownView = useRef(view.name)
  const busyRef = useRef(false)
  const code = view.name === 'code' && !view.expired ? view.code : null

  const afterClaim = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(afterClaim.current), [])

  // "Last synced" moves on while the page stays open.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  // After an action swaps the view, focus goes to it (the forms focus their own field).
  useEffect(() => {
    if (shownView.current === view.name) return
    shownView.current = view.name
    if (view.name !== 'word' && view.name !== 'enter') viewRef.current?.focus()
  }, [view.name])

  // While a code is shown, ask the server whether it was used or ran out.
  useEffect(() => {
    if (!code) return
    let cancelled = false
    const timer = setInterval(() => {
      const current = getSyncKey()
      if (!current) return
      codeStatus(current, code)
        .then((s) => {
          if (cancelled) return
          if (s.claimed) {
            setView({ name: 'home' })
            // Without this, the other device's entries would only arrive at the next focus or Done here.
            // Outlives this effect (the view change ends it), so it is cleared only when the page goes.
            clearTimeout(afterClaim.current)
            afterClaim.current = setTimeout(() => void syncNow(), AFTER_CLAIM_MS)
          } else if (s.expired) {
            setView({ name: 'code', code, expired: true })
            setMessage(RAN_OUT)
          }
        })
        .catch(() => {})
    }, POLL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [code])

  // One action at a time; failures turn into a line of copy.
  const run = async (action: () => Promise<void>, onError: (e: unknown) => string) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setMessage('')
    try {
      await action()
    } catch (e) {
      setMessage(onError(e))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const failedLine = (e: unknown) =>
    e instanceof ApiError && e.status === 429 ? TOO_MANY : "Couldn't reach the server. Try again."

  const showCode = async (forKey: string) => {
    const { code } = await requestCode(forKey)
    setView({ name: 'code', code, expired: false })
  }

  const startPairing = () => {
    setInput('')
    setMessage('')
    if (!key) return setView({ name: 'word' })
    void run(() => showCode(key), failedLine)
  }

  const onWord = (e: FormEvent) => {
    e.preventDefault()
    const word = input.trim()
    if (!word) return
    void run(
      async () => {
        const fresh = newKey()
        await createSpace(fresh, word)
        await joinSpace(fresh)
        // The device syncs from here on, so a failed code request must not bring the setup word back.
        setView({ name: 'home' })
        await showCode(fresh)
      },
      (err) => (err instanceof ApiError && err.status === 403 ? "That setup word isn't right." : failedLine(err)),
    )
  }

  const onCode = (e: FormEvent) => {
    e.preventDefault()
    const typed = input.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
    if (!typed) return
    void run(
      async () => {
        const claimed = await claimCode(typed)
        if (key && key !== claimed) return setView({ name: 'switch', key: claimed })
        await joinSpace(claimed)
        setView({ name: 'home' })
      },
      (err) =>
        err instanceof ApiError && err.status === 404
          ? "That code didn't work. Codes last 10 minutes."
          : failedLine(err),
    )
  }

  const reset = () => {
    setView({ name: 'home' })
    setInput('')
    setMessage('')
  }

  const home = view.name === 'home'

  return (
    <main className="mx-auto min-h-dvh max-w-[66ch] px-6 pt-10 pb-10">
      <header className="text-muted mb-12 flex items-baseline justify-between">
        <Link to="/history" className="group/underline hover:text-fg">
          <HoverUnderline>Back</HoverUnderline>
        </Link>
        <h1 className="text-fg">Sync</h1>
        <span className="w-10" aria-hidden />
      </header>

      {/* Always rendered and visible, so it is in the accessibility tree before anything is announced into it. */}
      <div role="status" className="mb-6 min-h-6">
        {home && key && <p>{SYNCING}</p>}
        {message && <p className="text-muted">{message}</p>}
      </div>

      <div ref={viewRef} tabIndex={-1} className="outline-none">
        {home && !key && (
          <>
            <p>Not syncing.</p>
            <p className="text-muted mt-1">Start on your phone, finish at your desk.</p>
          </>
        )}
        {home && key && (
          <>
            <p className="text-muted mt-1">
              {failing
                ? "Couldn't reach the server. Will try again."
                : lastSyncedAt
                  ? `Last synced ${relativeTime(lastSyncedAt, Math.max(now, lastSyncedAt))}.`
                  : ''}
            </p>
          </>
        )}

        {view.name === 'word' && (
          <form onSubmit={onWord} className="flex items-baseline gap-6">
            <div className="flex-1">
              <Field label="Setup word" value={input} onChange={setInput} secret />
            </div>
            <button type="submit" disabled={busy} className="group/underline hover:text-muted">
              <HoverUnderline>Continue</HoverUnderline>
            </button>
          </form>
        )}

        {view.name === 'enter' && (
          <form onSubmit={onCode} className="flex items-baseline gap-6">
            <div className="flex-1">
              <Field label="Code" value={input} onChange={setInput} />
            </div>
            <button type="submit" disabled={busy} className="group/underline hover:text-muted">
              <HoverUnderline>Continue</HoverUnderline>
            </button>
          </form>
        )}

        {view.name === 'code' && !view.expired && (
          <div>
            <p className="text-muted">Type this on your other device:</p>
            <p className="mt-6 font-mono text-4xl tracking-widest">{formatCode(view.code)}</p>
            <p className="text-muted mt-3 text-sm">Valid for 10 minutes.</p>
          </div>
        )}

        {view.name === 'switch' && <p>This device will switch to the other device's sync. Your entries come along.</p>}
        {view.name === 'stop' && <p>Stop syncing on this device? Your entries stay here.</p>}
      </div>

      <div className="text-muted mt-12 flex flex-wrap items-baseline gap-6">
        {home && (
          <>
            <Action onClick={startPairing}>{key ? 'Add another device' : 'Sync with another device'}</Action>
            <Action
              onClick={() => {
                setInput('')
                setMessage('')
                setView({ name: 'enter' })
              }}
            >
              I have a code
            </Action>
            {key && <Action onClick={() => setView({ name: 'stop' })}>Stop syncing on this device</Action>}
          </>
        )}
        {view.name === 'code' && view.expired && <Action onClick={startPairing}>Make a new code</Action>}
        {view.name === 'switch' && (
          <Action
            onClick={() =>
              void run(async () => {
                await joinSpace(view.key)
                setView({ name: 'home' })
              }, failedLine)
            }
          >
            Switch
          </Action>
        )}
        {view.name === 'stop' && (
          <Action
            onClick={() => {
              setView({ name: 'home' })
              // The key is forgotten at once; if clearing the old sync state fails, joining a space clears it again.
              void leaveSpace().catch(() => {})
            }}
          >
            Stop syncing
          </Action>
        )}
        {!home && <Action onClick={reset}>Cancel</Action>}
      </div>
    </main>
  )
}
