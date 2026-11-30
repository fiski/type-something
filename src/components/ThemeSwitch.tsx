import { HoverUnderline } from './HoverUnderline'
import { applyTheme, setTheme, useTheme, type ThemeChoice } from '../lib/prefs'

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

/** Laid out like FontSwitch, with the same quiet "(current)" after the chosen theme. */
export function ThemeSwitch() {
  const theme = useTheme()

  const choose = (value: ThemeChoice) => {
    setTheme(value)
    applyTheme(value)
  }

  return (
    <div className="flex gap-3 text-sm">
      {OPTIONS.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          onClick={() => choose(value)}
          className={`group/underline ${theme === value ? 'text-fg' : 'hover:text-fg'}`}
        >
          <HoverUnderline>{label}</HoverUnderline>
          {theme === value && (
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
