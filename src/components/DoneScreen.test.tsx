import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DoneScreen } from './DoneScreen'

const handlers = () => ({ onKeepTyping: vi.fn(), onBack: vi.fn() })

test('new entry: what you wrote, the reassurance, and two ways on', () => {
  render(<DoneScreen stats={{ isNew: true, wordsAdded: 312, totalWords: 312, activeMs: 9 * 60_000 }} {...handlers()} />)
  expect(screen.getByText('You wrote 312 words in 9 minutes.')).toBeInTheDocument()
  expect(screen.getByText("It's saved. You can always come back and type more.")).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Keep typing' })).toHaveFocus()
  expect(screen.getByRole('button', { name: 'Back to start' })).toBeInTheDocument()
  expect(screen.queryByText(/in total/)).not.toBeInTheDocument()
})

test('reopened entry shows words added and the total', () => {
  render(<DoneScreen stats={{ isNew: false, wordsAdded: 45, totalWords: 357, activeMs: 180_000 }} {...handlers()} />)
  expect(screen.getByText('You added 45 words in 3 minutes.')).toBeInTheDocument()
  expect(screen.getByText('357 words in total.')).toBeInTheDocument()
})

test('buttons call their handlers', async () => {
  const h = handlers()
  render(<DoneScreen stats={{ isNew: true, wordsAdded: 1, totalWords: 1, activeMs: 0 }} {...h} />)
  await userEvent.click(screen.getByRole('button', { name: 'Keep typing' }))
  await userEvent.click(screen.getByRole('button', { name: 'Back to start' }))
  expect(h.onKeepTyping).toHaveBeenCalledOnce()
  expect(h.onBack).toHaveBeenCalledOnce()
})
