import { useCallback, useState } from 'react'
import refreshIcon from '../assets/refresh.svg'
import type { Entry } from '../db/db'
import { newPrompt, promptOfTheDay, similarPrompt, type Prompt } from '../prompts/prompts'
import { BrowsePrompts } from './BrowsePrompts'

type Props = { entry: Entry; onChange: (patch: Partial<Entry>) => void }

const fromPrompt = (p: Prompt): Partial<Entry> => ({ promptId: p.id, promptText: p.text })

const isVisible = (entry: Entry) => !entry.promptHidden && Boolean(entry.promptText)

/** The prompt line itself, or nothing while it's hidden. */
export function PromptText({ entry, className = '' }: { entry: Entry; className?: string }) {
  return isVisible(entry) ? <p key={entry.promptText} className={`animate-fade-in-quick text-fg ${className}`}>{entry.promptText}</p> : null
}

/** hide · something else · similar · browse, or just "show" while the prompt is hidden. */
export function PromptControls({ entry, onChange }: Props) {
  const [browsing, setBrowsing] = useState(false)
  // Each refresh turns the icon once more, so the click visibly does something.
  const [spins, setSpins] = useState(0)
  const closeBrowse = useCallback(() => setBrowsing(false), [])

  const show = () =>
    onChange(entry.promptText ? { promptHidden: false } : { ...fromPrompt(promptOfTheDay(new Date())), promptHidden: false })

  if (!isVisible(entry)) {
    return (
      <button type="button" onClick={show} className="hover:text-fg">
        show
      </button>
    )
  }

  return (
    <>
      <div className="flex shrink-0 items-baseline gap-4 text-sm">
        <button type="button" onClick={() => onChange({ promptHidden: true })} className="hover:text-fg">
          hide
        </button>
        <button
          type="button"
          onClick={() => {
            setSpins((n) => n + 1)
            onChange(fromPrompt(newPrompt(entry.promptId)))
          }}
          aria-label="something else"
          title="something else"
          className="flex items-center self-center hover:text-fg"
        >
          {/* Masked so the icon takes the button's text color, like the word controls beside it. */}
          <span
            aria-hidden="true"
            className="block h-[1em] w-[0.826em] bg-current transition-transform duration-500 ease-out-quiet"
            style={{ mask: `url("${refreshIcon}") center / contain no-repeat`, transform: `rotate(${spins * 360}deg)` }}
          />
        </button>
        <button type="button" onClick={() => onChange(fromPrompt(similarPrompt(entry.promptId)))} className="hover:text-fg">
          similar
        </button>
        <button type="button" onClick={() => setBrowsing(true)} className="hover:text-fg">
          browse
        </button>
      </div>
      {browsing && (
        <BrowsePrompts
          onClose={closeBrowse}
          onPick={(p) => {
            onChange({ ...fromPrompt(p), promptHidden: false })
            setBrowsing(false)
          }}
        />
      )}
    </>
  )
}

/** Phone layout: the prompt with its controls underneath, at the top of the column. */
export function PromptBar({ entry, onChange }: Props) {
  if (!isVisible(entry)) {
    return (
      <div className="flex w-full justify-end">
        <PromptControls entry={entry} onChange={onChange} />
      </div>
    )
  }
  return (
    <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <PromptText entry={entry} />
      <PromptControls entry={entry} onChange={onChange} />
    </div>
  )
}
