import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getWritingPrefs, resetWritingPrefsForTests, setWritingPrefs } from '../lib/prefs'
import { SettingsSheet, WritingSettings, WritingToggles } from './WritingSettings'

afterEach(() => {
  cleanup()
  localStorage.clear()
  resetWritingPrefsForTests()
})

describe('WritingSettings', () => {
  it('focus options reflect and change the setting', async () => {
    render(<WritingSettings />)
    expect(screen.getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByRole('radio', { name: 'Paragraph' }))
    expect(getWritingPrefs().focus).toBe('paragraph')
    expect(screen.getByRole('radio', { name: 'Paragraph' })).toHaveAttribute('aria-checked', 'true')
  })

  it('typewriter switch toggles', async () => {
    render(<WritingSettings />)
    await userEvent.click(screen.getByRole('switch', { name: 'Typewriter scrolling' }))
    expect(screen.getByRole('switch', { name: 'Typewriter scrolling' })).toHaveAttribute('aria-checked', 'true')
    expect(getWritingPrefs().typewriter).toBe(true)
  })

  it('font choices are in the settings', () => {
    render(<WritingSettings />)
    expect(screen.getByRole('button', { name: 'Duo' })).toBeInTheDocument()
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

describe('WritingToggles', () => {
  it('Focus toggle uses the last unit', async () => {
    setWritingPrefs({ focus: 'paragraph' })
    setWritingPrefs({ focus: 'off' })
    render(<WritingToggles />)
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
    await userEvent.click(screen.getByRole('button', { name: 'Typewriter' }))
    expect(screen.getByRole('switch', { name: 'Typewriter scrolling' })).toHaveAttribute('aria-checked', 'true')
  })
})
