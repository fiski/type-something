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

/** Off, or one of the kinds of focus. Every kind keeps the typing line centred; Sentence and Paragraph also dim the rest. */
export type FocusSetting = 'off' | 'typewriter' | 'sentence' | 'paragraph'
export type FocusKind = Exclude<FocusSetting, 'off'>
/** The kinds that dim: what stays bright around the caret. */
export type FocusUnit = 'sentence' | 'paragraph'
export type WritingPrefs = { focus: FocusSetting; lastFocus: FocusKind }

const FOCUS_KEY = 'ts.focus'
const LAST_FOCUS_KEY = 'ts.lastFocus'
const FOCUS_KINDS: FocusKind[] = ['typewriter', 'sentence', 'paragraph']

const DEFAULT_WRITING: WritingPrefs = { focus: 'typewriter', lastFocus: 'typewriter' }

export function isCentred(p: WritingPrefs): boolean {
  return p.focus !== 'off'
}

export function dimUnit(p: WritingPrefs): FocusUnit | null {
  return p.focus === 'sentence' || p.focus === 'paragraph' ? p.focus : null
}

let writing: WritingPrefs | null = null
const listeners = new Set<() => void>()

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const isKind = (value: string | null): value is FocusKind => FOCUS_KINDS.includes(value as FocusKind)

function readWriting(): WritingPrefs {
  const focus = readStored(FOCUS_KEY)
  const last = readStored(LAST_FOCUS_KEY)
  return {
    focus: focus === 'off' || isKind(focus) ? focus : DEFAULT_WRITING.focus,
    lastFocus: isKind(last) ? last : DEFAULT_WRITING.lastFocus,
  }
}

export function getWritingPrefs(): WritingPrefs {
  if (!writing) writing = readWriting()
  return writing
}

export function setWritingPrefs(patch: Partial<WritingPrefs>): void {
  const next = { ...getWritingPrefs(), ...patch }
  if (patch.focus && patch.focus !== 'off') next.lastFocus = patch.focus
  writing = next
  try {
    localStorage.setItem(FOCUS_KEY, next.focus)
    localStorage.setItem(LAST_FOCUS_KEY, next.lastFocus)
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
