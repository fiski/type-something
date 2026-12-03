import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRef, useRef, useState } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { WritingPrefs } from '../lib/prefs'
import { WritingSurface } from './WritingSurface'

afterEach(cleanup)

const OFF: WritingPrefs = { focus: 'off', lastFocus: 'typewriter' }

function Harness({
  initial = '',
  prefs = OFF,
  onCaretMove,
  caretRef = createRef<HTMLSpanElement>(),
  recentreRef,
}: {
  initial?: string
  prefs?: WritingPrefs
  onCaretMove?: () => void
  caretRef?: React.RefObject<HTMLSpanElement | null>
  recentreRef?: React.RefObject<(() => void) | null>
}) {
  const [value, setValue] = useState(initial)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  return (
    <WritingSurface
      value={value}
      onChange={setValue}
      onBlur={() => {}}
      onKeyDown={() => {}}
      prefs={prefs}
      textareaRef={textareaRef}
      caretRef={caretRef}
      onCaretMove={onCaretMove}
      recentreRef={recentreRef}
    />
  )
}

function select(box: HTMLTextAreaElement, pos: number) {
  box.setSelectionRange(pos, pos)
  fireEvent.select(box)
}

describe('WritingSurface', () => {
  it('focus off: no mirror, a plain textarea', () => {
    render(<Harness />)
    expect(screen.queryByTestId('mirror')).toBeNull()
    expect(screen.getByRole('textbox')).not.toHaveClass('text-transparent')
  })

  // Logged on an iPhone: iOS draws the rest of a predicted word inline, inside the textarea but not in its value. The
  // mirror cannot show it, so the textarea wrapped a line the mirror did not, and the caret sat a line below the text.
  it('focus on: no inline word predictions, which would wrap the textarea differently from the mirror', () => {
    render(<Harness prefs={{ ...OFF, focus: 'typewriter' }} />)
    expect(screen.getByRole('textbox')).toHaveAttribute('writingsuggestions', 'false')
  })

  it('focus off: inline word predictions are left to the browser', () => {
    render(<Harness />)
    expect(screen.getByRole('textbox')).not.toHaveAttribute('writingsuggestions')
  })

  it('focus on: the current sentence is bright', () => {
    const { container } = render(<Harness initial="One. Two. Three." prefs={{ ...OFF, focus: 'sentence' }} />)
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    select(box, 7)
    expect(container.querySelector('[data-active]')?.textContent).toBe('Two. ')
    expect(box).toHaveClass('text-transparent')
  })

  it('paragraph unit', () => {
    const { container } = render(
      <Harness initial={'a. b.\nc. d.'} prefs={{ ...OFF, focus: 'paragraph' }} />,
    )
    select(screen.getByRole('textbox') as HTMLTextAreaElement, 8)
    expect(container.querySelector('[data-active]')?.textContent).toBe('c. d.')
  })

  it('mirror always matches the value', async () => {
    render(<Harness prefs={{ ...OFF, focus: 'sentence' }} />)
    await userEvent.type(screen.getByRole('textbox'), 'x{Enter}')
    const mirror = screen.getByTestId('mirror')
    expect(mirror.textContent?.startsWith('x\n')).toBe(true)
    const caret = mirror.querySelector('[data-caret]')
    expect(caret).not.toBeNull()
    // The caret marker sits after the typed text.
    const range = document.createRange()
    range.selectNodeContents(mirror)
    range.setEndBefore(caret!)
    expect(range.toString()).toBe('x\n')
  })

  it('typewriter: mirror is invisible (measure only) and the text is not dimmed', () => {
    const { container } = render(<Harness initial="One. Two." prefs={{ ...OFF, focus: 'typewriter' }} />)
    expect(screen.getByTestId('mirror')).toHaveClass('invisible')
    expect(screen.getByTestId('mirror')).not.toHaveClass('text-dim')
    expect(container.querySelector('[data-active]')).toBeNull()
    expect(screen.getByRole('textbox')).not.toHaveClass('text-transparent')
  })

  it('switching between typewriter and sentence keeps the same textarea', () => {
    const { container, rerender } = render(<Harness initial="One. Two. Three." prefs={{ ...OFF, focus: 'typewriter' }} />)
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    select(box, 7)
    rerender(<Harness initial="One. Two. Three." prefs={{ ...OFF, focus: 'sentence' }} />)
    expect(screen.getByRole('textbox')).toBe(box)
    expect(container.querySelector('[data-active]')?.textContent).toBe('Two. ')
    expect(box).toHaveClass('text-transparent')
    rerender(<Harness initial="One. Two. Three." prefs={{ ...OFF, focus: 'typewriter' }} />)
    expect(screen.getByRole('textbox')).toBe(box)
    expect(box).not.toHaveClass('text-transparent')
  })

  it('onCaretMove fires after keyboard input with the marker in place, not on pointer selection', async () => {
    const caretRef = createRef<HTMLSpanElement>()
    const seen: (string | undefined)[] = []
    const onCaretMove = vi.fn(() => {
      const range = document.createRange()
      range.selectNodeContents(screen.getByTestId('mirror'))
      range.setEndBefore(caretRef.current!)
      seen.push(range.toString())
    })
    render(<Harness initial="abc" prefs={{ ...OFF, focus: 'typewriter' }} onCaretMove={onCaretMove} caretRef={caretRef} />)
    // A pointer selection (RTL's fireEvent.select also fires keyUp, so drive the mouse instead).
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    box.focus()
    fireEvent.mouseDown(box)
    box.setSelectionRange(1, 1)
    fireEvent.mouseUp(box)
    expect(onCaretMove).not.toHaveBeenCalled()
    await userEvent.type(screen.getByRole('textbox'), 'x', { initialSelectionStart: 3, initialSelectionEnd: 3 })
    expect(onCaretMove).toHaveBeenCalled()
    expect(seen.every((s) => s === 'abcx')).toBe(true)
  })

  it('turning focus on mid-document starts from the caret the textarea already has', () => {
    const { container, rerender } = render(<Harness initial="One. Two. Three." />)
    ;(screen.getByRole('textbox') as HTMLTextAreaElement).setSelectionRange(7, 7)
    rerender(<Harness initial="One. Two. Three." prefs={{ ...OFF, focus: 'sentence' }} />)
    expect(container.querySelector('[data-active]')?.textContent).toBe('Two. ')
  })

  it('toggling focus keeps the same textarea, so caret and undo survive', () => {
    const { rerender } = render(<Harness initial="One. Two. Three." />)
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    box.setSelectionRange(7, 7)
    rerender(<Harness initial="One. Two. Three." prefs={{ ...OFF, focus: 'sentence' }} />)
    expect(screen.getByRole('textbox')).toBe(box)
    rerender(<Harness initial="One. Two. Three." />)
    expect(screen.getByRole('textbox')).toBe(box)
    expect(box.selectionStart).toBe(7)
    expect(box.selectionEnd).toBe(7)
  })

  it('recentre reports an instant caret move from where the textarea caret is, with the marker there', () => {
    const caretRef = createRef<HTMLSpanElement>()
    const recentreRef = createRef<() => void>()
    const seen: string[] = []
    const onCaretMove = vi.fn(() => {
      const range = document.createRange()
      range.selectNodeContents(screen.getByTestId('mirror'))
      range.setEndBefore(caretRef.current!)
      seen.push(range.toString())
    })
    render(
      <Harness
        initial="One. Two."
        prefs={{ ...OFF, focus: 'typewriter' }}
        onCaretMove={onCaretMove}
        caretRef={caretRef}
        recentreRef={recentreRef}
      />,
    )
    ;(screen.getByRole('textbox') as HTMLTextAreaElement).setSelectionRange(4, 4)
    act(() => recentreRef.current!())
    expect(onCaretMove).toHaveBeenCalledTimes(1)
    expect(onCaretMove).toHaveBeenCalledWith({ instant: true })
    expect(seen).toEqual(['One.'])
  })

  it('recentre does nothing with focus off', () => {
    const recentreRef = createRef<() => void>()
    const onCaretMove = vi.fn()
    render(<Harness initial="abc" onCaretMove={onCaretMove} recentreRef={recentreRef} />)
    act(() => recentreRef.current?.())
    expect(onCaretMove).not.toHaveBeenCalled()
  })

  it('a typed character scrolls once, not again on its keyup', async () => {
    const onCaretMove = vi.fn()
    render(<Harness initial="abc" prefs={{ ...OFF, focus: 'typewriter' }} onCaretMove={onCaretMove} />)
    await userEvent.type(screen.getByRole('textbox'), 'x', { initialSelectionStart: 3, initialSelectionEnd: 3 })
    expect(onCaretMove).toHaveBeenCalledTimes(1)
  })

  it('a key that leaves the selection alone (Shift, Cmd, Cmd+C) does not scroll', async () => {
    const onCaretMove = vi.fn()
    render(<Harness initial="abc" prefs={{ ...OFF, focus: 'typewriter' }} onCaretMove={onCaretMove} />)
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    box.focus()
    box.setSelectionRange(0, 3)
    await userEvent.keyboard('{Shift}{Meta}')
    // Cmd+C: user-event would type the "c", so send the keys as a browser does, with no input.
    fireEvent.keyDown(box, { key: 'Meta', metaKey: true })
    fireEvent.keyDown(box, { key: 'c', metaKey: true })
    fireEvent.keyUp(box, { key: 'c', metaKey: true })
    fireEvent.keyUp(box, { key: 'Meta' })
    expect(box.selectionEnd).toBe(3)
    expect(onCaretMove).not.toHaveBeenCalled()
  })

  it('a key that moves the caret scrolls', async () => {
    const onCaretMove = vi.fn()
    render(<Harness initial="abc" prefs={{ ...OFF, focus: 'typewriter' }} onCaretMove={onCaretMove} />)
    const box = screen.getByRole('textbox') as HTMLTextAreaElement
    box.focus()
    box.setSelectionRange(3, 3)
    await userEvent.keyboard('{ArrowLeft}')
    expect(box.selectionStart).toBe(2)
    expect(onCaretMove).toHaveBeenCalledTimes(1)
  })
})
