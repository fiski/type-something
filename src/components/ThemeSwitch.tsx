import { HoverUnderline } from './HoverUnderline'
import { applyTheme, setTheme, useTheme, type ThemeChoice } from '../lib/prefs'

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

/** Laid out like FontSwitch in the settings panel: the chosen theme in bold, its underline drawn. */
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
          className={`group/underline ${theme === value ? 'text-fg font-bold' : 'hover:text-fg'}`}
        >
          <HoverUnderline on={theme === value}>{label}</HoverUnderline>
        </button>
      ))}
    </div>
  )
}
