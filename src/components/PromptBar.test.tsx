import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Entry } from '../db/db'
import { newDraft } from '../db/entries'
import { CATEGORIES, CATEGORY_LABELS, PROMPTS, getPrompt, promptOfTheDay } from '../prompts/prompts'
import { PromptBar } from './PromptBar'

function setup(entry: Entry) {
  const onChange = vi.fn()
  render(<PromptBar entry={entry} onChange={onChange} />)
  return onChange
}

const prompted = () => newDraft('prompted')

/** Opens the Nudge me menu and returns it. */
async function openMenu() {
  await userEvent.click(screen.getByRole('button', { name: 'Nudge me' }))
  return screen.getByRole('dialog', { name: 'Nudge options' })
}
const items = (menu: HTMLElement) => within(menu).getAllByRole('button').map((b) => b.textContent)

test('a visible prompt shows its text, a refresh button and Nudge me, with every action in its menu', async () => {
  const entry = prompted()
  setup(entry)
  expect(screen.getByText(entry.promptText!)).toBeInTheDocument()
  expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Another prompt', 'Nudge me'])
  expect(items(await openMenu())).toEqual(['Hide prompt', 'Something else', 'Similar', 'Browse all…'])
})

test('the refresh button beside a prompted entry swaps in a different prompt', async () => {
  const entry = prompted()
  const onChange = setup(entry)
  await userEvent.click(screen.getByRole('button', { name: 'Another prompt' }))
  const patch = onChange.mock.calls[0][0]
  expect(patch.promptId).not.toBe(entry.promptId)
  expect(getPrompt(patch.promptId)?.text).toBe(patch.promptText)
})

test('a free entry that picked a prompt gets no refresh button beside it', () => {
  const day = promptOfTheDay(new Date())
  setup({ ...newDraft('free'), promptId: day.id, promptText: day.text, promptHidden: false })
  expect(screen.getByText(day.text)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Another prompt' })).not.toBeInTheDocument()
})

test('Hide prompt hides it and closes the menu', async () => {
  const onChange = setup(prompted())
  await userEvent.click(within(await openMenu()).getByRole('button', { name: 'Hide prompt' }))
  expect(onChange).toHaveBeenCalledWith({ promptHidden: true })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('a hidden prompt offers Show prompt, which reveals the same prompt', async () => {
  const entry = { ...prompted(), promptHidden: true }
  const onChange = setup(entry)
  expect(screen.queryByText(entry.promptText!)).not.toBeInTheDocument()
  await userEvent.click(within(await openMenu()).getByRole('button', { name: 'Show prompt' }))
  expect(onChange).toHaveBeenCalledWith({ promptHidden: false })
})

test('a free entry offers the prompt of the day, and no Similar', async () => {
  const onChange = setup(newDraft('free'))
  const menu = await openMenu()
  expect(items(menu)).toEqual(['Prompt of the day', 'Something else', 'Browse all…'])
  await userEvent.click(within(menu).getByRole('button', { name: 'Prompt of the day' }))
  const day = promptOfTheDay(new Date())
  expect(onChange).toHaveBeenCalledWith({ promptId: day.id, promptText: day.text, promptHidden: false })
})

test('Something else picks a different prompt, shows it, and keeps the menu open for another go', async () => {
  const entry = { ...prompted(), promptHidden: true }
  const onChange = setup(entry)
  await userEvent.click(within(await openMenu()).getByRole('button', { name: 'Something else' }))
  const patch = onChange.mock.calls[0][0]
  expect(patch.promptId).not.toBe(entry.promptId)
  expect(getPrompt(patch.promptId)?.text).toBe(patch.promptText)
  expect(patch.promptHidden).toBe(false)
  expect(screen.getByRole('dialog', { name: 'Nudge options' })).toBeInTheDocument()
})

test('Similar picks a different prompt from the same category', async () => {
  const entry = prompted()
  const onChange = setup(entry)
  await userEvent.click(within(await openMenu()).getByRole('button', { name: 'Similar' }))
  const patch = onChange.mock.calls[0][0]
  expect(patch.promptId).not.toBe(entry.promptId)
  expect(getPrompt(patch.promptId)?.category).toBe(getPrompt(entry.promptId!)?.category)
})

test('an entry whose prompt was removed shows its snapshot and Similar still works', async () => {
  const onChange = setup({ ...prompted(), promptId: 'no-longer-exists', promptText: 'Old prompt' })
  expect(screen.getByText('Old prompt')).toBeInTheDocument()
  await userEvent.click(within(await openMenu()).getByRole('button', { name: 'Similar' }))
  expect(getPrompt(onChange.mock.calls[0][0].promptId)).toBeDefined()
})

test('the menu closes on Escape, on a click outside, and on the Nudge me button again', async () => {
  setup(prompted())
  await openMenu()
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await openMenu()
  await userEvent.click(document.body)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await openMenu()
  await userEvent.click(screen.getByRole('button', { name: 'Nudge me' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('browse lists every prompt by category; picking one sets it and closes', async () => {
  const onChange = setup(prompted())
  await userEvent.click(within(await openMenu()).getByRole('button', { name: 'Browse all…' }))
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
  await userEvent.click(within(await openMenu()).getByRole('button', { name: 'Browse all…' }))
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(onChange).not.toHaveBeenCalled()
})
