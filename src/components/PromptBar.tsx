import { useCallback, useState } from 'react'
import type { Entry } from '../db/db'
import { newPrompt, promptOfTheDay, similarPrompt, type Prompt } from '../prompts/prompts'
import { BrowsePrompts } from './BrowsePrompts'

type Props = { entry: Entry; onChange: (patch: Partial<Entry>) => void }

const fromPrompt = (p: Prompt): Partial<Entry> => ({ promptId: p.id, promptText: p.text })

export function PromptBar({ entry, onChange }: Props) {
  const [browsing, setBrowsing] = useState(false)
  const closeBrowse = useCallback(() => setBrowsing(false), [])
  const visible = !entry.promptHidden && Boolean(entry.promptText)

  const show = () =>
    onChange(entry.promptText ? { promptHidden: false } : { ...fromPrompt(promptOfTheDay(new Date())), promptHidden: false })

  if (!visible) {
    return (
      <div className="flex w-full justify-end">
        <button type="button" onClick={show} className="hover:text-fg">
          show
        </button>
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <p className="text-fg">{entry.promptText}</p>
      <div className="flex shrink-0 gap-4 text-sm">
        <button type="button" onClick={() => onChange({ promptHidden: true })} className="hover:text-fg">
          hide
        </button>
        <button type="button" onClick={() => onChange(fromPrompt(newPrompt(entry.promptId)))} className="hover:text-fg">
          new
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
    </div>
  )
}
