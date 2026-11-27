import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Entry } from '../db/db'
import { newDraft } from '../db/entries'
import { CATEGORIES, PROMPTS, getPrompt, promptOfTheDay } from '../prompts/prompts'
import { CATEGORY_LABELS } from './BrowsePrompts'
import { PromptBar } from './PromptBar'

function setup(entry: Entry) {
  const onChange = vi.fn()
  render(<PromptBar entry={entry} onChange={onChange} />)
  return onChange
}

const prompted = () => newDraft('prompted')

test('a visible prompt shows its text and the four controls', () => {
  const entry = prompted()
  setup(entry)
  expect(screen.getByText(entry.promptText!)).toBeInTheDocument()
  for (const name of ['hide', 'something else', 'similar', 'browse']) expect(screen.getByRole('button', { name })).toBeInTheDocument()
})

test('hide hides the prompt', async () => {
  const onChange = setup(prompted())
  await userEvent.click(screen.getByRole('button', { name: 'hide' }))
  expect(onChange).toHaveBeenCalledWith({ promptHidden: true })
})

test('a hidden prompt shows only "show"', () => {
  const entry = { ...prompted(), promptHidden: true }
  setup(entry)
  expect(screen.queryByText(entry.promptText!)).not.toBeInTheDocument()
  expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['show'])
})

test('show on a hidden prompt reveals the same prompt', async () => {
  const entry = { ...prompted(), promptHidden: true }
  const onChange = setup(entry)
  await userEvent.click(screen.getByRole('button', { name: 'show' }))
  expect(onChange).toHaveBeenCalledWith({ promptHidden: false })
})

test('show on a free entry without a prompt brings in the prompt of the day', async () => {
  const onChange = setup(newDraft('free'))
  await userEvent.click(screen.getByRole('button', { name: 'show' }))
  const day = promptOfTheDay(new Date())
  expect(onChange).toHaveBeenCalledWith({ promptId: day.id, promptText: day.text, promptHidden: false })
})

test('new picks a different prompt', async () => {
  const entry = prompted()
  const onChange = setup(entry)
  await userEvent.click(screen.getByRole('button', { name: 'something else' }))
  const patch = onChange.mock.calls[0][0]
  expect(patch.promptId).not.toBe(entry.promptId)
  expect(getPrompt(patch.promptId)?.text).toBe(patch.promptText)
})

test('similar picks a different prompt from the same category', async () => {
  const entry = prompted()
  const onChange = setup(entry)
  await userEvent.click(screen.getByRole('button', { name: 'similar' }))
  const patch = onChange.mock.calls[0][0]
  expect(patch.promptId).not.toBe(entry.promptId)
  expect(getPrompt(patch.promptId)?.category).toBe(getPrompt(entry.promptId!)?.category)
})

test('an entry whose prompt was removed shows its snapshot and similar still works', async () => {
  const onChange = setup({ ...prompted(), promptId: 'no-longer-exists', promptText: 'Old prompt' })
  expect(screen.getByText('Old prompt')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'similar' }))
  expect(getPrompt(onChange.mock.calls[0][0].promptId)).toBeDefined()
})

test('browse lists every prompt by category; picking one sets it and closes', async () => {
  const onChange = setup(prompted())
  await userEvent.click(screen.getByRole('button', { name: 'browse' }))
  const dialog = screen.getByRole('dialog', { name: 'All prompts' })
  for (const c of CATEGORIES) expect(within(dialog).getByRole('heading', { name: CATEGORY_LABELS[c] })).toBeInTheDocument()
  expect(within(dialog).getAllByRole('button', { name: (n) => PROMPTS.some((p) => p.text === n) })).toHaveLength(PROMPTS.length)
  const pick = PROMPTS[5]
  await userEvent.click(within(dialog).getByRole('button', { name: pick.text }))
  expect(onChange).toHaveBeenCalledWith({ promptId: pick.id, promptText: pick.text, promptHidden: false })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('Escape closes the browser without changing anything', async () => {
  const onChange = setup(prompted())
  await userEvent.click(screen.getByRole('button', { name: 'browse' }))
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(onChange).not.toHaveBeenCalled()
})
