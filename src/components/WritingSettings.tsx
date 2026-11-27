import { useEffect, useRef, type ReactNode } from 'react'
import { setWritingPrefs, useWritingPrefs, type FocusSetting } from '../lib/prefs'
import { FontSwitch } from './FontSwitch'

const FOCUS_OPTIONS: { value: FocusSetting; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'sentence', label: 'Sentence' },
  { value: 'paragraph', label: 'Paragraph' },
]

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-4">
      <h3 className="text-muted mb-1 text-sm">{title}</h3>
      {children}
    </section>
  )
}

export function WritingSettings() {
  const [prefs] = useWritingPrefs()

  return (
    <div className="text-fg">
      <Group title="Font">
        <div className="flex min-h-11 items-center">
          <FontSwitch />
        </div>
      </Group>
      <Group title="Focus">
        <div role="radiogroup" aria-label="Focus" className="flex flex-col">
          {FOCUS_OPTIONS.map(({ value, label }) => {
            const checked = prefs.focus === value
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() => setWritingPrefs({ focus: value })}
                className="flex min-h-11 w-full items-center justify-between text-left hover:opacity-60"
              >
                <span>{label}</span>
                <span aria-hidden="true" className={checked ? 'text-fg' : 'invisible'}>
                  ✓
                </span>
              </button>
            )
          })}
        </div>
        <p className="text-muted mt-1 text-sm">Dims everything except what you're writing now.</p>
      </Group>
      <section>
        <button
          type="button"
          role="switch"
          aria-checked={prefs.typewriter}
          onClick={() => setWritingPrefs({ typewriter: !prefs.typewriter })}
          className="flex min-h-11 w-full items-center justify-between text-left hover:opacity-60"
        >
          <span>Typewriter scrolling</span>
          <span
            aria-hidden="true"
            className={`flex h-6 w-10 items-center rounded-full p-0.5 transition-colors ${prefs.typewriter ? 'bg-fg' : 'bg-fg/20'}`}
          >
            <span
              className={`bg-bg block size-5 rounded-full transition-transform ${prefs.typewriter ? 'translate-x-4' : ''}`}
            />
          </span>
        </button>
        <p className="text-muted mt-1 text-sm">Keeps the line you're typing at the same height on screen.</p>
      </section>
    </div>
  )
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
}

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  useEscape(onClose)

  return (
    <div data-testid="scrim" className="fixed inset-0 z-10 flex items-end bg-black/20" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Writing settings"
        className="bg-bg w-full rounded-t-2xl px-6 pt-5 pb-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-baseline justify-between">
          <p className="text-muted">Writing settings</p>
          <button type="button" onClick={onClose} className="text-muted hover:text-fg">
            close
          </button>
        </div>
        <WritingSettings />
      </div>
    </div>
  )
}

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEscape(onClose)

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [onClose])

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label="Writing settings"
      className="bg-bg absolute top-full right-6 z-10 w-80 rounded-lg px-5 py-4 shadow-[0_4px_24px_rgb(25_25_25/0.12)]"
    >
      <WritingSettings />
    </div>
  )
}

export function WritingToggles() {
  const [prefs] = useWritingPrefs()
  const focusOn = prefs.focus !== 'off'

  return (
    <div className="flex gap-3 text-sm">
      <button
        type="button"
        aria-pressed={focusOn}
        onClick={() => setWritingPrefs({ focus: focusOn ? 'off' : prefs.focusUnit })}
        className={focusOn ? 'text-fg' : 'text-muted hover:text-fg'}
      >
        Focus
      </button>
      <button
        type="button"
        aria-pressed={prefs.typewriter}
        onClick={() => setWritingPrefs({ typewriter: !prefs.typewriter })}
        className={prefs.typewriter ? 'text-fg' : 'text-muted hover:text-fg'}
      >
        Typewriter
      </button>
    </div>
  )
}
