import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  getWordCountShown,
  getWritingPrefs,
  resetFontForTests,
  resetWordCountForTests,
  resetWritingPrefsForTests,
  setFont,
  setWritingPrefs,
} from '../lib/prefs'
import { SettingsPanel, SettingsSheet, WritingSettings, WritingToggles } from './WritingSettings'

afterEach(() => {
  cleanup()
  localStorage.clear()
  resetWritingPrefsForTests()
  resetWordCountForTests()
  resetFontForTests()
  vi.restoreAllMocks()
})

describe('WritingSettings', () => {
  it('shows the text size slider in the desktop panel only, not the phone sheet', () => {
    const panel = render(<SettingsPanel onClose={() => {}} />)
    expect(screen.getByRole('slider', { name: 'Text size' })).toBeInTheDocument()
    panel.unmount()
    render(<SettingsSheet onClose={() => {}} />)
    expect(screen.queryByRole('slider', { name: 'Text size' })).not.toBeInTheDocument()
  })

  it('focus kinds reflect and change the setting while focus is on', async () => {
    render(<WritingSettings />)
    const names = screen.getAllByRole('radio').map((r) => r.textContent?.replace('✓', '').trim())
    expect(names).toEqual(['Steady', 'Sentence', 'Paragraph', 'Trail', 'Pixel'])
    expect(screen.getByRole('radio', { name: 'Paragraph' })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByRole('radio', { name: 'Steady' }))
    expect(getWritingPrefs().focus).toBe('typewriter')
    expect(screen.getByRole('radio', { name: 'Steady' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Paragraph' })).toHaveAttribute('aria-checked', 'false')
  })

  it('a switch turns focus off and back on, to the kind that was chosen', async () => {
    render(<WritingSettings />)
    const focus = screen.getByRole('switch', { name: 'Focus' })
    expect(focus).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(focus)
    expect(getWritingPrefs().focus).toBe('off')
    expect(focus).toHaveAttribute('aria-checked', 'false')
    // Off keeps the kind on show, so it is clear what turning it back on brings.
    expect(screen.getByRole('radio', { name: 'Paragraph' })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(focus)
    expect(getWritingPrefs().focus).toBe('paragraph')
    expect(focus).toHaveAttribute('aria-checked', 'true')
  })

  it('with focus off, picking a kind only chooses it: the switch alone turns focus on', async () => {
    setWritingPrefs({ focus: 'off' })
    render(<WritingSettings />)
    await userEvent.click(screen.getByRole('radio', { name: 'Sentence' }))
    expect(getWritingPrefs().focus).toBe('off')
    expect(screen.getByRole('switch', { name: 'Focus' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('radio', { name: 'Sentence' })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByRole('switch', { name: 'Focus' }))
    expect(getWritingPrefs().focus).toBe('sentence')
  })

  it('has one Focus choice: no separate typewriter switch, and the new hint', () => {
    render(<WritingSettings />)
    expect(screen.queryByRole('switch', { name: 'Typewriter scrolling' })).toBeNull()
    expect(screen.queryByRole('switch', { name: /typewriter/i })).toBeNull()
    expect(
      screen.getByText("Keeps the line you're typing in the middle of the screen. Sentence and Paragraph also dim the rest. Trail shows only the last few letters; Pixel turns everything else into blocks, so no one can read over your shoulder."),
    ).toBeInTheDocument()
  })

  it('font choices are in the settings', () => {
    render(<WritingSettings />)
    expect(screen.getByRole('button', { name: 'Duo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lexend' })).toBeInTheDocument()
  })

  it('the sheet closes on Escape, close and the scrim', async () => {
    const a = vi.fn()
    const { unmount } = render(<SettingsSheet onClose={a} />)
    await userEvent.keyboard('{Escape}')
    expect(a).toHaveBeenCalledTimes(1)
    unmount()

    const b = vi.fn()
    const r2 = render(<SettingsSheet onClose={b} />)
    await userEvent.click(screen.getByRole('button', { name: 'close' }))
    expect(b).toHaveBeenCalledTimes(1)
    r2.unmount()

    const c = vi.fn()
    render(<SettingsSheet onClose={c} />)
    await userEvent.click(screen.getByTestId('scrim'))
    expect(c).toHaveBeenCalledTimes(1)
  })
})

describe('SettingsSheet and SettingsPanel', () => {
  // Seen on an iPhone: a swipe on the sheet, which has nothing of its own to scroll, scrolled the text behind it.
  it('the phone sheet holds the page behind it still while open, and scrolls itself if it is too tall', () => {
    const { unmount } = render(<SettingsSheet onClose={() => {}} />)
    expect(document.documentElement.style.overflow).toBe('hidden')
    expect(screen.getByRole('dialog')).toHaveClass('overflow-y-auto')
    unmount()
    expect(document.documentElement.style.overflow).toBe('')
  })

  it('the phone sheet is modal; the desktop panel is not', () => {
    const { unmount } = render(<SettingsSheet onClose={() => {}} />)
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true')
    unmount()
    render(<SettingsPanel onClose={() => {}} />)
    expect(screen.getByRole('dialog')).not.toHaveAttribute('aria-modal')
  })

  it('the desktop panel stays put when a font change moves the button it hangs from', () => {
    // A dyslexia font adds a fourth item to the top bar, which pushes the Aa button (and the panel under it) right.
    let anchorLeft = 300
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { left: anchorLeft + (parseFloat(this.style.marginLeft) || 0) } as DOMRect
    })
    render(<SettingsPanel onClose={() => {}} />)
    const panel = screen.getByRole('dialog')
    anchorLeft = 370
    act(() => setFont('atkinson'))
    expect(panel.getBoundingClientRect().left).toBe(300)
    anchorLeft = 300
    act(() => setFont('duo'))
    expect(panel.getBoundingClientRect().left).toBe(300)
  })

  it('the desktop panel stays put when a web font finishes loading and the bar reflows', () => {
    const fonts = new EventTarget()
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true })
    let anchorLeft = 300
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { left: anchorLeft + (parseFloat(this.style.marginLeft) || 0) } as DOMRect
    })
    render(<SettingsPanel onClose={() => {}} />)
    const panel = screen.getByRole('dialog')
    anchorLeft = 314
    act(() => {
      fonts.dispatchEvent(new Event('loadingdone'))
    })
    expect(panel.getBoundingClientRect().left).toBe(300)
    delete (document as { fonts?: unknown }).fonts
  })
})

describe('WritingToggles', () => {
  it('Focus toggle is on by default and has no Typewriter neighbour', () => {
    render(<WritingToggles />)
    expect(screen.getByRole('button', { name: 'Focus' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: 'Typewriter' })).toBeNull()
  })

  it('Focus toggle turns off and back on to the last kind', async () => {
    setWritingPrefs({ focus: 'paragraph' })
    setWritingPrefs({ focus: 'off' })
    render(<WritingToggles />)
    expect(screen.getByRole('button', { name: 'Focus' })).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'Focus' }))
    expect(getWritingPrefs().focus).toBe('paragraph')
    expect(screen.getByRole('button', { name: 'Focus' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Focus' }))
    expect(getWritingPrefs().focus).toBe('off')
  })

  it('toggles and settings stay in sync', async () => {
    render(
      <>
        <WritingToggles />
        <WritingSettings />
      </>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Focus' }))
    expect(screen.getByRole('switch', { name: 'Focus' })).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'Focus' }))
    expect(screen.getByRole('switch', { name: 'Focus' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Paragraph' })).toHaveAttribute('aria-checked', 'true')
  })

  it('word count is a switch, off at first, in both the panel and the sheet', async () => {
    const panel = render(<SettingsPanel onClose={() => {}} />)
    const toggle = screen.getByRole('switch', { name: 'Word count' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(toggle)
    expect(getWordCountShown()).toBe(true)
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    panel.unmount()
    render(<SettingsSheet onClose={() => {}} />)
    expect(screen.getByRole('switch', { name: 'Word count' })).toHaveAttribute('aria-checked', 'true')
  })
})
