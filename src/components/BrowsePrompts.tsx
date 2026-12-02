import { useEffect, useState } from 'react'
import { matches } from '../lib/search'
import { CATEGORIES, CATEGORY_LABELS, PROMPTS, type Category, type Prompt } from '../prompts/prompts'
import { HoverUnderline } from './HoverUnderline'

const FILTER = 'group/underline text-muted hover:text-fg aria-pressed:text-fg text-sm'

export function BrowsePrompts({ onPick, onClose }: { onPick: (p: Prompt) => void; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<Category | null>(null)

  // Escape clears a search first, so a stray press doesn't throw away what was typed.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (query) setQuery('')
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, query])

  const shown = PROMPTS.filter((p) => (category === null || p.category === category) && matches(p.text, query))
  const sections = (category === null ? CATEGORIES : [category])
    .map((c) => [c, shown.filter((p) => p.category === c)] as const)
    .filter(([, list]) => list.length > 0)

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
          <button type="button" onClick={onClose} className="group/underline text-muted hover:text-fg">
            <HoverUnderline>close</HoverUnderline>
          </button>
        </div>
        <input
          type="search"
          aria-label="Search prompts"
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="placeholder:text-muted border-muted/40 focus:border-fg mb-4 w-full border-b bg-transparent pb-2 outline-none"
        />
        <div role="group" aria-label="Categories" className="mb-10 flex flex-wrap gap-x-4 gap-y-2">
          <button type="button" aria-pressed={category === null} onClick={() => setCategory(null)} className={FILTER}>
            <HoverUnderline>All</HoverUnderline>
          </button>
          {CATEGORIES.map((c) => (
            <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={FILTER}>
              <HoverUnderline>{CATEGORY_LABELS[c]}</HoverUnderline>
            </button>
          ))}
        </div>
        {sections.length === 0 && <p className="text-muted">Nothing matches "{query.trim()}".</p>}
        {sections.map(([c, list]) => (
          <section key={c} className="mb-10">
            <h2 className="text-muted mb-3 text-sm">{CATEGORY_LABELS[c]}</h2>
            <ul className="flex flex-col gap-2">
              {list.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => onPick(p)} className="group/underline text-left hover:opacity-60">
                    <HoverUnderline>{p.text}</HoverUnderline>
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
