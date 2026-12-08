import { useSyncExternalStore } from 'react'

export type FontChoice = 'mono' | 'duo' | 'quattro' | 'atkinson' | 'atkinson-mono' | 'lexend'

/** The iA Writer fonts, always on show. */
export const MAIN_FONTS: FontChoice[] = ['mono', 'duo', 'quattro']
/** Fonts made for dyslexic and low-vision readers, in their own row. */
export const DYSLEXIA_FONTS: FontChoice[] = ['atkinson', 'atkinson-mono', 'lexend']

const KEY = 'ts.font'
const FONTS: FontChoice[] = [...MAIN_FONTS, ...DYSLEXIA_FONTS]
const LEXEND_CSS = 'https://fonts.googleapis.com/css2?family=Lexend:wght@400;700&display=swap'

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
  // Lexend comes from Google Fonts. Link it only once someone picks it, so nobody else's browser contacts Google.
  // The link stays after switching away: the font is cached by then, and removing it would gain nothing.
  if (font === 'lexend' && !document.head.querySelector('link[data-font-link="lexend"]')) {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = LEXEND_CSS
    link.dataset.fontLink = 'lexend'
    document.head.appendChild(link)
  }
}

/** System follows the OS (the CSS does that on its own); Light and Dark pin it. */
export type ThemeChoice = 'system' | 'light' | 'dark'

const THEME_KEY = 'ts.theme'
const THEMES: ThemeChoice[] = ['system', 'light', 'dark']
/** The browser bar's colour for each theme, matching --color-bg. */
const THEME_COLORS = { light: '#F7F7F7', dark: '#151515' } as const

let theme: ThemeChoice | null = null
const themeListeners = new Set<() => void>()

export function getTheme(): ThemeChoice {
  if (!theme) {
    const stored = readStored(THEME_KEY)
    theme = THEMES.includes(stored as ThemeChoice) ? (stored as ThemeChoice) : 'system'
  }
  return theme
}

export function setTheme(next: ThemeChoice): void {
  theme = next
  try {
    localStorage.setItem(THEME_KEY, next)
  } catch {
    // Storage unavailable: the choice lasts for this page only.
  }
  themeListeners.forEach((listener) => listener())
}

function subscribeTheme(listener: () => void): () => void {
  themeListeners.add(listener)
  return () => themeListeners.delete(listener)
}

export function useTheme(): ThemeChoice {
  return useSyncExternalStore(subscribeTheme, getTheme, () => 'system')
}

export function resetThemeForTests(): void {
  theme = null
}

/**
 * Pins the page to a theme, or hands it back to the OS. index.html has one theme-color tag per OS scheme; a pinned
 * theme points both at its own colour so the browser bar matches whatever the OS says.
 */
export function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement
  if (choice === 'system') delete root.dataset.theme
  else root.dataset.theme = choice
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    const scheme = meta.media.includes('dark') ? 'dark' : 'light'
    meta.content = THEME_COLORS[choice === 'system' ? scheme : choice]
  })
}

/**
 * Off, or one of the kinds of focus. Every kind keeps the typing line centred; Sentence and Paragraph also dim the
 * rest, Trail leaves only the last few characters typed bright, under a vignette, and Pixel pixelates all but those
 * few characters, so someone glancing at the screen can't read it.
 */
export type FocusSetting = 'off' | 'typewriter' | 'sentence' | 'paragraph' | 'trail' | 'pixel'
export type FocusKind = Exclude<FocusSetting, 'off'>
/** The kinds that dim: what stays bright around the caret. */
export type FocusUnit = 'sentence' | 'paragraph' | 'trail' | 'pixel'
export type WritingPrefs = { focus: FocusSetting; lastFocus: FocusKind }

const FOCUS_KEY = 'ts.focus'
const LAST_FOCUS_KEY = 'ts.lastFocus'
const FOCUS_KINDS: FocusKind[] = ['typewriter', 'sentence', 'paragraph', 'trail', 'pixel']

const DEFAULT_WRITING: WritingPrefs = { focus: 'paragraph', lastFocus: 'paragraph' }

export function isCentred(p: WritingPrefs): boolean {
  return p.focus !== 'off'
}

export function dimUnit(p: WritingPrefs): FocusUnit | null {
  return p.focus === 'typewriter' || p.focus === 'off' ? null : p.focus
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

/** The writing text's size on a desktop, in px. Phones keep the default for now. */
export const TEXT_SIZES = [14, 16, 18, 20, 22, 24, 26] as const
export type TextSize = (typeof TEXT_SIZES)[number]
/** The size the text had before it could be changed (text-xl). */
export const DEFAULT_TEXT_SIZE: TextSize = 20

const TEXT_SIZE_KEY = 'ts.textSize'
let textSize: TextSize | null = null
const textSizeListeners = new Set<() => void>()

export function getTextSize(): TextSize {
  if (!textSize) {
    const stored = Number(readStored(TEXT_SIZE_KEY))
    textSize = TEXT_SIZES.includes(stored as TextSize) ? (stored as TextSize) : DEFAULT_TEXT_SIZE
  }
  return textSize
}

export function setTextSize(next: TextSize): void {
  textSize = next
  try {
    localStorage.setItem(TEXT_SIZE_KEY, String(next))
  } catch {
    // Storage unavailable: the choice lasts for this page only.
  }
  textSizeListeners.forEach((listener) => listener())
}

function subscribeTextSize(listener: () => void): () => void {
  textSizeListeners.add(listener)
  return () => textSizeListeners.delete(listener)
}

export function useTextSize(): TextSize {
  return useSyncExternalStore(subscribeTextSize, getTextSize, () => DEFAULT_TEXT_SIZE)
}

export function resetTextSizeForTests(): void {
  textSize = null
}

/** The CSS uses it only at desktop width (see --text-writing in index.css). */
export function applyTextSize(size: TextSize): void {
  document.documentElement.style.setProperty('--text-size-desktop', `${size / 16}rem`)
}

/** A faint word count while writing. Off unless chosen, so it doesn't become a goal. */
const WORD_COUNT_KEY = 'ts.wordCount'
let wordCountShown: boolean | null = null
const wordCountListeners = new Set<() => void>()

export function getWordCountShown(): boolean {
  if (wordCountShown === null) wordCountShown = readStored(WORD_COUNT_KEY) === 'on'
  return wordCountShown
}

export function setWordCountShown(next: boolean): void {
  wordCountShown = next
  try {
    localStorage.setItem(WORD_COUNT_KEY, next ? 'on' : 'off')
  } catch {
    // Storage unavailable: the choice lasts for this page only.
  }
  wordCountListeners.forEach((listener) => listener())
}

function subscribeWordCount(listener: () => void): () => void {
  wordCountListeners.add(listener)
  return () => wordCountListeners.delete(listener)
}

export function useWordCountShown(): boolean {
  return useSyncExternalStore(subscribeWordCount, getWordCountShown, () => false)
}

export function resetWordCountForTests(): void {
  wordCountShown = null
}

/** The screen dims around the cursor after a while with no typing or moving. On unless turned off. */
const IDLE_DIM_KEY = 'ts.idleDim'
let idleDim: boolean | null = null
const idleDimListeners = new Set<() => void>()

export function getIdleDim(): boolean {
  if (idleDim === null) idleDim = readStored(IDLE_DIM_KEY) !== 'off'
  return idleDim
}

export function setIdleDim(next: boolean): void {
  idleDim = next
  try {
    localStorage.setItem(IDLE_DIM_KEY, next ? 'on' : 'off')
  } catch {
    // Storage unavailable: the choice lasts for this page only.
  }
  idleDimListeners.forEach((listener) => listener())
}

function subscribeIdleDim(listener: () => void): () => void {
  idleDimListeners.add(listener)
  return () => idleDimListeners.delete(listener)
}

export function useIdleDim(): boolean {
  return useSyncExternalStore(subscribeIdleDim, getIdleDim, () => true)
}

export function resetIdleDimForTests(): void {
  idleDim = null
}
