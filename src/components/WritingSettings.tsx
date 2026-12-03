import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import {
  setWordCountShown,
  setWritingPrefs,
  useFont,
  useWordCountShown,
  useWritingPrefs,
  type FocusSetting,
} from '../lib/prefs'
import { FontSwitch } from './FontSwitch'
import { HoverUnderline } from './HoverUnderline'
import { TextSizeSlider } from './TextSizeSlider'
import { ThemeSwitch } from './ThemeSwitch'

const FOCUS_OPTIONS: { value: FocusSetting; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'typewriter', label: 'Typewriter' },
  { value: 'sentence', label: 'Sentence' },
  { value: 'paragraph', label: 'Paragraph' },
]

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-4 last:mb-0">
      <h3 className="text-muted mb-1 text-sm">{title}</h3>
      {children}
    </section>
  )
}

/** `showTextSize`: the size slider, on the desktop only for now (phones keep the default size). */
export function WritingSettings({ showTextSize = false }: { showTextSize?: boolean }) {
  const [prefs] = useWritingPrefs()
  const wordCount = useWordCountShown()

  return (
    <div className="text-fg">
      <Group title="Font">
        <div className="flex min-h-11 items-center">
          <FontSwitch markCurrent showAll />
        </div>
      </Group>
      {showTextSize && (
        <Group title="Size">
          <TextSizeSlider />
        </Group>
      )}
      <Group title="Theme">
        <div className="flex min-h-11 items-center">
          <ThemeSwitch />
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
                className="group/underline flex min-h-11 w-full items-center justify-between text-left hover:opacity-60"
              >
                <HoverUnderline>{label}</HoverUnderline>
                <span aria-hidden="true" className={`transition-opacity duration-150 ${checked ? 'opacity-100' : 'opacity-0'}`}>
                  ✓
                </span>
              </button>
            )
          })}
        </div>
        <p className="text-muted mt-1 text-sm">
          Keeps the line you're typing in the middle of the screen. Sentence and Paragraph also dim the rest.
        </p>
      </Group>
      <Group title="Word count">
        <button
          type="button"
          role="switch"
          aria-checked={wordCount}
          onClick={() => setWordCountShown(!wordCount)}
          className="group/underline flex min-h-11 w-full items-center justify-between text-left hover:opacity-60"
        >
          <HoverUnderline>Show word count</HoverUnderline>
          <span aria-hidden="true" className={`transition-opacity duration-150 ${wordCount ? 'opacity-100' : 'opacity-0'}`}>
            ✓
          </span>
        </button>
        <p className="text-muted mt-1 text-sm">Faint, and it fades with the other controls while you type.</p>
      </Group>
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
    <div data-testid="scrim" className="animate-fade-in-quick fixed inset-0 z-10 flex items-end bg-black/20" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Writing settings"
        className="animate-sheet-in bg-bg ring-edge w-full ring-1 rounded-t-2xl px-6 pt-5 pb-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-baseline justify-between">
          <p className="text-muted">Writing settings</p>
          <button type="button" onClick={onClose} className="group/underline text-muted hover:text-fg">
            <HoverUnderline>close</HoverUnderline>
          </button>
        </div>
        <WritingSettings />
      </div>
    </div>
  )
}

/** `clickedOn` is where the pointer went down when a click outside closed it; absent for Escape. */
export function SettingsPanel({ onClose }: { onClose: (clickedOn?: Node) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEscape(onClose)

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose(e.target as Node)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [onClose])

  // Picking a dyslexia font adds an item to the top bar, which pushes the Aa button, and this panel with it, sideways
  // under the pointer. Hold the panel where it opened: after each font change, and again once a web font has loaded
  // and the bar has reflowed, shift it back by however far it moved.
  const font = useFont()
  const openedAt = useRef<number | null>(null)
  const holdInPlace = useCallback(() => {
    const el = ref.current
    if (!el) return
    const shift = parseFloat(el.style.marginLeft) || 0
    const unshifted = el.getBoundingClientRect().left - shift
    if (openedAt.current === null) openedAt.current = unshifted
    else el.style.marginLeft = `${openedAt.current - unshifted}px`
  }, [])
  useLayoutEffect(holdInPlace, [font, holdInPlace])
  useEffect(() => {
    const fonts = document.fonts as FontFaceSet | undefined
    fonts?.addEventListener('loadingdone', holdInPlace)
    return () => fonts?.removeEventListener('loadingdone', holdInPlace)
  }, [holdInPlace])

  return (
    <div
      ref={ref}
      // Not modal: the text and the bar stay usable around it, and it closes on any click outside.
      role="dialog"
      aria-label="Writing settings"
      // Under the Aa button, its text in line with "Aa", at the bar's lower edge (the bar's py-5); full-size text again.
      className="animate-drop-in bg-bg absolute top-full -left-5 z-10 mt-5 w-80 rounded-lg px-5 py-4 text-base ring-edge shadow-[0_4px_24px_var(--color-shadow)] ring-1"
    >
      <WritingSettings showTextSize />
    </div>
  )
}

/** `onToggle` runs after each click, e.g. to give the keys back to the text. */
export function WritingToggles({ onToggle }: { onToggle?: () => void }) {
  const [prefs] = useWritingPrefs()
  const focusOn = prefs.focus !== 'off'

  return (
    <div className="flex gap-3 text-sm">
      <button
        type="button"
        aria-pressed={focusOn}
        onClick={() => {
          setWritingPrefs({ focus: focusOn ? 'off' : prefs.lastFocus })
          onToggle?.()
        }}
        className={`group/underline ${focusOn ? 'text-fg' : 'text-muted hover:text-fg'}`}
      >
        <HoverUnderline>Focus</HoverUnderline>
      </button>
    </div>
  )
}
