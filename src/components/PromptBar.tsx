import { useCallback, useEffect, useRef, useState } from 'react'
import refreshIcon from '../assets/refresh.svg'
import type { Entry } from '../db/db'
import { newPrompt, promptOfTheDay, similarPrompt, type Prompt } from '../prompts/prompts'
import { BrowsePrompts } from './BrowsePrompts'
import { HoverUnderline } from './HoverUnderline'

type Props = { entry: Entry; onChange: (patch: Partial<Entry>) => void }

const fromPrompt = (p: Prompt): Partial<Entry> => ({ promptId: p.id, promptText: p.text })

const isVisible = (entry: Entry) => !entry.promptHidden && Boolean(entry.promptText)

/** The refresh arrows, masked so they take the text color. Each new `spins` turns them once more. */
function RefreshIcon({ spins }: { spins: number }) {
  return (
    <span
      aria-hidden="true"
      className="block h-[0.85em] w-[0.7em] bg-current transition-transform duration-500 ease-out-quiet"
      style={{ mask: `url("${refreshIcon}") center / contain no-repeat`, transform: `rotate(${spins * 360}deg)` }}
    />
  )
}

type TextProps = {
  entry: Entry
  className?: string
  /** Given, a prompted entry gets a refresh button after its prompt that swaps in another one. */
  onChange?: (patch: Partial<Entry>) => void
}

/** The prompt line itself, or nothing while it's hidden. */
export function PromptText({ entry, className = '', onChange }: TextProps) {
  const [spins, setSpins] = useState(0)
  if (!isVisible(entry)) return null
  return (
    <p className={`text-fg ${className}`}>
      {/* Keyed so each new prompt fades in; the button stays put, so its spin carries on. */}
      <span key={entry.promptText} className="animate-fade-in-quick">
        {entry.promptText}
      </span>
      {entry.mode === 'prompted' && onChange && (
        <button
          type="button"
          aria-label="Another prompt"
          onClick={() => {
            setSpins((n) => n + 1)
            onChange(fromPrompt(newPrompt(entry.promptId)))
          }}
          className="text-muted hover:text-fg -my-2 ml-1 inline-flex translate-y-[0.1em] p-2 align-baseline transition-colors"
        >
          <RefreshIcon spins={spins} />
        </button>
      )}
    </p>
  )
}

type ControlsProps = Props & {
  /** Runs when the menu opens or closes, e.g. to keep the bar from fading or to give the keys back to the text. */
  onOpenChange?: (open: boolean) => void
}

const ITEM = 'group/underline flex min-h-11 w-full items-center gap-2 text-left hover:opacity-60'

/** A "Nudge me" button whose menu, under it like the Aa panel, holds every prompt action. */
export function PromptControls({ entry, onChange, onOpenChange }: ControlsProps) {
  const [open, setOpenState] = useState(false)
  const [browsing, setBrowsing] = useState(false)
  // Each refresh turns the icon once more, so the click visibly does something.
  const [spins, setSpins] = useState(0)
  const panel = useRef<HTMLDivElement>(null)
  const closeBrowse = useCallback(() => setBrowsing(false), [])

  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next)
      onOpenChange?.(next)
    },
    [onOpenChange],
  )

  // Closes on Escape and on any mousedown outside, like the settings panel.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onDown = (e: MouseEvent) => {
      if (panel.current && !panel.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [open, setOpen])

  const visible = isVisible(entry)
  // Picking a prompt always shows it, even if the old one was hidden.
  const pick = (p: Prompt) => onChange({ ...fromPrompt(p), promptHidden: false })

  // The first line says what happens to the prompt line itself: hide it, bring it back, or get a first one.
  const first = visible
    ? { label: 'Hide prompt', run: () => onChange({ promptHidden: true }) }
    : entry.promptText
      ? { label: 'Show prompt', run: () => onChange({ promptHidden: false }) }
      : { label: 'Prompt of the day', run: () => pick(promptOfTheDay(new Date())) }

  return (
    <span className="relative text-sm">
      <button
        type="button"
        aria-expanded={open}
        // The menu closes on any mousedown outside it. Keep this button's mousedown from reaching it,
        // so a click here toggles the menu shut instead of closing and reopening it.
        onMouseDown={(e) => e.stopPropagation()}
        onClick={() => setOpen(!open)}
        className="group/underline hover:text-fg"
      >
        <HoverUnderline>Nudge me</HoverUnderline>
      </button>
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label="Nudge options"
          className="animate-drop-in bg-bg text-fg absolute top-full -right-5 z-10 mt-5 w-64 rounded-lg px-5 py-3 text-base ring-edge shadow-[0_4px_24px_var(--color-shadow)] ring-1"
        >
          <button
            type="button"
            className={ITEM}
            onClick={() => {
              first.run()
              setOpen(false)
            }}
          >
            <HoverUnderline>{first.label}</HoverUnderline>
          </button>
          {/* Something else and Similar keep the menu open, so they can be clicked again until a prompt fits. */}
          <button
            type="button"
            className={ITEM}
            onClick={() => {
              setSpins((n) => n + 1)
              pick(newPrompt(entry.promptId))
            }}
          >
            <HoverUnderline>Something else</HoverUnderline>
            <span className="text-muted">
              <RefreshIcon spins={spins} />
            </span>
          </button>
          {entry.promptId && (
            <button type="button" className={ITEM} onClick={() => pick(similarPrompt(entry.promptId))}>
              <HoverUnderline>Similar</HoverUnderline>
            </button>
          )}
          <button
            type="button"
            className={ITEM}
            onClick={() => {
              setOpen(false)
              setBrowsing(true)
            }}
          >
            <HoverUnderline>Browse all…</HoverUnderline>
          </button>
        </div>
      )}
      {browsing && (
        <BrowsePrompts
          onClose={closeBrowse}
          onPick={(p) => {
            pick(p)
            setBrowsing(false)
          }}
        />
      )}
    </span>
  )
}

/** Phone layout: the prompt with its Nudge me button, at the top of the column. */
export function PromptBar({ entry, onChange, onOpenChange }: ControlsProps) {
  if (!isVisible(entry)) {
    return (
      <div className="flex w-full justify-end">
        <PromptControls entry={entry} onChange={onChange} onOpenChange={onOpenChange} />
      </div>
    )
  }
  return (
    // The button stays on the right, so its menu (anchored to its right edge) opens on screen.
    <div className="flex w-full items-baseline justify-between gap-6">
      <PromptText entry={entry} onChange={onChange} className="min-w-0" />
      <PromptControls entry={entry} onChange={onChange} onOpenChange={onOpenChange} />
    </div>
  )
}
