import { useSyncExternalStore } from 'react'

export type FontChoice = 'mono' | 'duo' | 'quattro'

const KEY = 'ts.font'
const FONTS: FontChoice[] = ['mono', 'duo', 'quattro']

// The font is one shared value: every switch on screen reads it from here, so they cannot drift apart.
let font: FontChoice | null = null
const fontListeners = new Set<() => void>()

export function getFont(): FontChoice {
  if (font) return font
  try {
    const stored = localStorage.getItem(KEY)
    font = FONTS.includes(stored as FontChoice) ? (stored as FontChoice) : 'duo'
  } catch {
    font = 'duo'
  }
  return font
}

export function setFont(next: FontChoice): void {
  font = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // Storage unavailable (private mode, blocked): the choice lasts for this page only.
  }
  fontListeners.forEach((listener) => listener())
}

function subscribeFont(listener: () => void): () => void {
  fontListeners.add(listener)
  return () => fontListeners.delete(listener)
}

/** The current font, kept in step with every other reader. */
export function useFont(): FontChoice {
  return useSyncExternalStore(subscribeFont, getFont, () => 'duo')
}

export function resetFontForTests(): void {
  font = null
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
