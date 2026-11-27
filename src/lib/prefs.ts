import { useSyncExternalStore } from 'react'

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

export type FocusSetting = 'off' | 'sentence' | 'paragraph'
export type FocusUnit = 'sentence' | 'paragraph'
export type WritingPrefs = { focus: FocusSetting; focusUnit: FocusUnit; typewriter: boolean }

const FOCUS_KEY = 'ts.focus'
const FOCUS_UNIT_KEY = 'ts.focusUnit'
const TYPEWRITER_KEY = 'ts.typewriter'

const DEFAULT_WRITING: WritingPrefs = { focus: 'off', focusUnit: 'sentence', typewriter: false }

let writing: WritingPrefs | null = null
const listeners = new Set<() => void>()

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function readWriting(): WritingPrefs {
  const focus = readStored(FOCUS_KEY)
  const unit = readStored(FOCUS_UNIT_KEY)
  return {
    focus: focus === 'sentence' || focus === 'paragraph' ? focus : 'off',
    focusUnit: unit === 'paragraph' ? 'paragraph' : 'sentence',
    typewriter: readStored(TYPEWRITER_KEY) === 'true',
  }
}

export function getWritingPrefs(): WritingPrefs {
  if (!writing) writing = readWriting()
  return writing
}

export function setWritingPrefs(patch: Partial<WritingPrefs>): void {
  const next = { ...getWritingPrefs(), ...patch }
  if (patch.focus === 'sentence' || patch.focus === 'paragraph') next.focusUnit = patch.focus
  writing = next
  try {
    localStorage.setItem(FOCUS_KEY, next.focus)
    localStorage.setItem(FOCUS_UNIT_KEY, next.focusUnit)
    localStorage.setItem(TYPEWRITER_KEY, String(next.typewriter))
  } catch {
    // Storage unavailable: the choice lasts for this page only.
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useWritingPrefs(): [WritingPrefs, (patch: Partial<WritingPrefs>) => void] {
  const prefs = useSyncExternalStore(subscribe, getWritingPrefs, () => DEFAULT_WRITING)
  return [prefs, setWritingPrefs]
}

export function resetWritingPrefsForTests(): void {
  writing = null
}
