import darkIcon from '../assets/theme-dark.svg'
import lightIcon from '../assets/theme-light.svg'
import { applyTheme, setTheme, useTheme } from '../lib/prefs'
import { DARK_QUERY, useMediaQuery } from '../lib/useMediaQuery'

/**
 * One button that flips between light and dark, showing the theme you're in. Flipping pins the theme; the Theme row
 * in the writing settings is where System (follow the OS) is picked again.
 */
export function ThemeToggle() {
  const theme = useTheme()
  const osDark = useMediaQuery(DARK_QUERY)
  const current = theme === 'system' ? (osDark ? 'dark' : 'light') : theme
  const next = current === 'dark' ? 'light' : 'dark'

  return (
    <button
      type="button"
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      onClick={() => {
        setTheme(next)
        applyTheme(next)
      }}
      // A 44px target around the 24px icon, without pushing the bar's text apart.
      className="hover:text-fg -m-2.5 self-center p-2.5"
    >
      <span
        aria-hidden="true"
        data-icon={current}
        className="block size-6 bg-current"
        style={{ mask: `url("${current === 'dark' ? darkIcon : lightIcon}") center / contain no-repeat` }}
      />
    </button>
  )
}
