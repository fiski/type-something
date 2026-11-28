import { HoverUnderline } from './HoverUnderline'
import { applyFont, setFont, useFont, type FontChoice } from '../lib/prefs'

const OPTIONS: { value: FontChoice; label: string }[] = [
  { value: 'mono', label: 'Mono' },
  { value: 'duo', label: 'Duo' },
  { value: 'quattro', label: 'Quattro' },
]

/** `markCurrent` adds a quiet "(current)" after the chosen font, for places where color alone doesn't set it apart. */
export function FontSwitch({ markCurrent = false }: { markCurrent?: boolean }) {
  const font = useFont()

  const choose = (value: FontChoice) => {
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
          className={`group/underline ${font === value ? 'text-fg' : 'hover:text-fg'}`}
        >
          <HoverUnderline>{label}</HoverUnderline>
          {/* aria-pressed already tells screen readers, so this stays out of the button's name. */}
          {markCurrent && font === value && (
            <span aria-hidden="true" className="text-muted">
              {' '}
              (current)
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
