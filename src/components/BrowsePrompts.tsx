import { useEffect } from 'react'
import { CATEGORIES, PROMPTS, type Category, type Prompt } from '../prompts/prompts'

export const CATEGORY_LABELS: Record<Category, string> = {
  question: 'Questions',
  memory: 'Memories',
  observation: 'Observations',
  imagine: 'Imagine',
  gratitude: 'Gratitude',
  opinion: 'Opinions',
}

export function BrowsePrompts({ onPick, onClose }: { onPick: (p: Prompt) => void; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="animate-fade-in-quick bg-bg/95 fixed inset-0 z-10 overflow-y-auto" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="All prompts"
        className="animate-rise-in text-fg mx-auto max-w-[66ch] px-6 py-12"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-10 flex items-baseline justify-between">
          <p className="text-muted">Pick something to type about</p>
          <button type="button" onClick={onClose} className="text-muted hover:text-fg">
            close
          </button>
        </div>
        {CATEGORIES.map((category) => (
          <section key={category} className="mb-10">
            <h2 className="text-muted mb-3 text-sm">{CATEGORY_LABELS[category]}</h2>
            <ul className="flex flex-col gap-2">
              {PROMPTS.filter((p) => p.category === category).map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => onPick(p)} className="text-left hover:opacity-60">
                    {p.text}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
