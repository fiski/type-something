import { useState } from 'react'
import { applyFont, getFont, setFont, type FontChoice } from '../lib/prefs'

const OPTIONS: { value: FontChoice; label: string }[] = [
  { value: 'mono', label: 'Mono' },
  { value: 'duo', label: 'Duo' },
  { value: 'quattro', label: 'Quattro' },
]

export function FontSwitch() {
  const [font, setCurrent] = useState(getFont)

  const choose = (value: FontChoice) => {
    setCurrent(value)
    setFont(value)
    applyFont(value)
  }

  return (
    <div className="flex gap-3 text-sm">
      {OPTIONS.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={font === value}
          onClick={() => choose(value)}
          className={font === value ? 'text-fg' : 'hover:text-fg'}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
