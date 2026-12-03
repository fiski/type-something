import { HoverUnderline } from './HoverUnderline'
import { applyFont, DYSLEXIA_FONTS, MAIN_FONTS, setFont, useFont, type FontChoice } from '../lib/prefs'

const LABELS: Record<FontChoice, string> = {
  mono: 'Mono',
  duo: 'Duo',
  quattro: 'Quattro',
  atkinson: 'Atkinson',
  'atkinson-mono': 'Atkinson Mono',
  lexend: 'Lexend',
}

/**
 * `markCurrent` adds a quiet "(current)" after the chosen font, for places where color alone doesn't set it apart.
 * `showAll` adds the "For dyslexia" row below the iA fonts, for the settings panel. Without it the switch stays short
 * for the top bars: just the iA fonts, plus the current font when it is one of the dyslexia ones.
 */
export function FontSwitch({ markCurrent = false, showAll = false }: { markCurrent?: boolean; showAll?: boolean }) {
  const font = useFont()

  const choose = (value: FontChoice) => {
    setFont(value)
    applyFont(value)
  }

  const button = (value: FontChoice) => (
    <button
      key={value}
      type="button"
      aria-pressed={font === value}
      onClick={() => choose(value)}
      className={`group/underline ${font === value ? 'text-fg' : 'hover:text-fg'}`}
    >
      <HoverUnderline>{LABELS[value]}</HoverUnderline>
      {/* aria-pressed already tells screen readers, so this stays out of the button's name. */}
      {markCurrent && font === value && (
        <span aria-hidden="true" className="text-muted">
          {' '}
          (current)
        </span>
      )}
    </button>
  )

  if (!showAll) {
    const shown = DYSLEXIA_FONTS.includes(font) ? [...MAIN_FONTS, font] : MAIN_FONTS
    return <div className="flex gap-3 text-sm">{shown.map(button)}</div>
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap gap-x-3 gap-y-1">{MAIN_FONTS.map(button)}</div>
      <div>
        {/* The group carries the name for screen readers, so the visible label isn't read twice. */}
        <p aria-hidden="true" className="text-muted mb-1">
          For dyslexia
        </p>
        <div role="group" aria-label="For dyslexia" className="flex flex-wrap gap-x-3 gap-y-1">
          {DYSLEXIA_FONTS.map(button)}
        </div>
      </div>
    </div>
  )
}
