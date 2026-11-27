export type FontChoice = 'mono' | 'duo' | 'quattro'

const KEY = 'ts.font'
const FONTS: FontChoice[] = ['mono', 'duo', 'quattro']

export function getFont(): FontChoice {
  try {
    const stored = localStorage.getItem(KEY)
    return FONTS.includes(stored as FontChoice) ? (stored as FontChoice) : 'duo'
  } catch {
    return 'duo'
  }
}

export function setFont(font: FontChoice): void {
  try {
    localStorage.setItem(KEY, font)
  } catch {
    // Storage unavailable (private mode, blocked): the choice lasts for this page only.
  }
}

export function applyFont(font: FontChoice): void {
  document.documentElement.dataset.font = font
}
