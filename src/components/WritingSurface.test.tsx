import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRef, useRef, useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { WritingPrefs } from '../lib/prefs'
import { WritingSurface } from './WritingSurface'

afterEach(cleanup)

const OFF: WritingPrefs = { focus: 'off', focusUnit: 'sentence', typewriter: false }

function Harness({
  initial = '',
  prefs = OFF,
  onCaretMove,
  caretRef = createRef<HTMLSpanElement>(),
}: {
  initial?: string
  prefs?: WritingPrefs
  onCaretMove?: () => void
  caretRef?: React.RefObject<HTMLSpanElement | null>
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
    />
  )
}

function select(box: HTMLTextAreaElement, pos: number) {
  box.setSelectionRange(pos, pos)
  fireEvent.select(box)
}

describe('WritingSurface', () => {
  it('with everything off there is no mirror', () => {
    render(<Harness />)
    expect(screen.queryByTestId('mirror')).toBeNull()
    expect(screen.getByRole('textbox')).not.toHaveClass('text-transparent')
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
      <Harness initial={'a. b.\nc. d.'} prefs={{ ...OFF, focus: 'paragraph', focusUnit: 'paragraph' }} />,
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

  it('typewriter only: mirror is invisible', () => {
    render(<Harness prefs={{ ...OFF, typewriter: true }} />)
    expect(screen.getByTestId('mirror')).toHaveClass('invisible')
    expect(screen.getByRole('textbox')).not.toHaveClass('text-transparent')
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
    render(<Harness initial="abc" prefs={{ ...OFF, typewriter: true }} onCaretMove={onCaretMove} caretRef={caretRef} />)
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
})
