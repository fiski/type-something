import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { db } from '../db/db'
import { deleteEntry, getEntry, newDraft, saveEntry } from '../db/entries'
import { promptOfTheDay } from '../prompts/prompts'
import { routes } from '../routes'

const ID = '11111111-2222-4333-8444-555555555555'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const view = render(<RouterProvider router={router} />)
  return { router, ...view }
}

const sleep = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)))

test('new free entry: empty focused canvas, nothing saved', async () => {
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  expect(box).toHaveValue('')
  expect(box).toHaveFocus()
  expect(await db.entries.count()).toBe(0)
})

test('typing autosaves after the debounce', async () => {
  renderAt(`/write/${ID}?mode=free`)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Write' }), 'hello world')
  await waitFor(async () => expect((await getEntry(ID))?.text).toBe('hello world'), { timeout: 1500 })
})

test('pagehide flushes immediately, without waiting for the debounce', async () => {
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  fireEvent.change(box, { target: { value: 'abc' } })
  await sleep(50)
  expect(await getEntry(ID)).toBeUndefined()
  fireEvent(window, new Event('pagehide'))
  await sleep(50)
  expect((await getEntry(ID))?.text).toBe('abc')
})

test('hidden tab flushes immediately', async () => {
  renderAt(`/write/${ID}?mode=free`)
  fireEvent.change(await screen.findByRole('textbox', { name: 'Write' }), { target: { value: 'tab' } })
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
  fireEvent(document, new Event('visibilitychange'))
  await sleep(50)
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  expect((await getEntry(ID))?.text).toBe('tab')
})

test('reloading a never-saved draft shows an empty canvas in the URL mode', async () => {
  const first = renderAt(`/write/${ID}?mode=prompted`)
  await screen.findByRole('textbox', { name: 'Write' })
  first.unmount()
  renderAt(`/write/${ID}?mode=prompted`)
  expect(await screen.findByRole('textbox', { name: 'Write' })).toHaveValue('')
  expect(screen.getByText(promptOfTheDay(new Date()).text)).toBeInTheDocument()
  expect(await db.entries.count()).toBe(0)
})

test('existing entry opens with its text and the cursor at the end', async () => {
  await saveEntry({ ...newDraft('free', 1, ID), text: 'already here' })
  renderAt(`/write/${ID}`)
  const box = (await screen.findByDisplayValue('already here')) as HTMLTextAreaElement
  expect(box.selectionStart).toBe('already here'.length)
  expect(box).toHaveFocus()
})

test('tombstoned entry redirects to start', async () => {
  await saveEntry({ ...newDraft('free', 1, ID), text: 'gone' })
  await deleteEntry(ID)
  const { router } = renderAt(`/write/${ID}?mode=free`)
  await waitFor(() => expect(router.state.location.pathname).toBe('/'))
})

test('unknown id without a mode redirects to start', async () => {
  const { router } = renderAt(`/write/${ID}`)
  await waitFor(() => expect(router.state.location.pathname).toBe('/'))
})

test.each([
  ['the Done button', async () => userEvent.click(screen.getByRole('button', { name: 'Done' }))],
  ['Cmd+Enter', async () => userEvent.keyboard('{Meta>}{Enter}{/Meta}')],
  ['Ctrl+Enter', async () => userEvent.keyboard('{Control>}{Enter}{/Control}')],
])('Done via %s finishes the entry', async (_, press) => {
  renderAt(`/write/${ID}?mode=free`)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Write' }), 'two words')
  await press()
  expect(await screen.findByText('You wrote 2 words in under a minute.')).toBeInTheDocument()
  await waitFor(async () => {
    const saved = await getEntry(ID)
    expect(saved?.text).toBe('two words')
    expect(saved?.finishedAt).toEqual(expect.any(Number))
    expect(saved?.activeMs).toBeGreaterThan(0)
  })
})

test('Done on a blank new draft goes back to start without saving', async () => {
  const { router } = renderAt(`/write/${ID}?mode=free`)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Write' }), '   ')
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  expect(await db.entries.count()).toBe(0)
})

test('Done on an emptied saved entry tombstones it and goes to start', async () => {
  await saveEntry({ ...newDraft('free', 1, ID), text: 'x' })
  const { router } = renderAt(`/write/${ID}`)
  await userEvent.clear(await screen.findByDisplayValue('x'))
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  await waitFor(async () => expect((await getEntry(ID))?.deletedAt).toEqual(expect.any(Number)))
})

test('leaving the canvas with an emptied saved entry tombstones it', async () => {
  await saveEntry({ ...newDraft('free', 1, ID), text: 'x' })
  const { unmount } = renderAt(`/write/${ID}`)
  await userEvent.clear(await screen.findByDisplayValue('x'))
  unmount()
  await waitFor(async () => {
    const saved = await getEntry(ID)
    expect(saved?.text).toBe('')
    expect(saved?.deletedAt).toEqual(expect.any(Number))
  })
})

test('controls fade while typing and return on mouse move or a pause', async () => {
  renderAt(`/write/${ID}?mode=free`)
  const box = await screen.findByRole('textbox', { name: 'Write' })
  const controls = screen.getByTestId('controls')
  expect(controls).toHaveAttribute('data-faded', 'false')
  await userEvent.type(box, 'a')
  expect(controls).toHaveAttribute('data-faded', 'true')
  fireEvent.mouseMove(window)
  expect(controls).toHaveAttribute('data-faded', 'false')
  await userEvent.type(box, 'b')
  expect(controls).toHaveAttribute('data-faded', 'true')
  await waitFor(() => expect(controls).toHaveAttribute('data-faded', 'false'), { timeout: 2500 })
})

test('the canvas shows prompt controls and the font switch', async () => {
  renderAt(`/write/${ID}?mode=prompted`)
  await screen.findByRole('textbox', { name: 'Write' })
  expect(screen.getByRole('button', { name: 'hide' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Duo' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'hide' }))
  expect(screen.queryByText(promptOfTheDay(new Date()).text)).not.toBeInTheDocument()
})

test('Keep typing returns to the text; a second Done counts only the new words', async () => {
  renderAt(`/write/${ID}?mode=free`)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Write' }), 'one two')
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(await screen.findByText("It's saved. You can always come back and type more.")).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Keep typing' }))
  const box = (await screen.findByRole('textbox', { name: 'Write' })) as HTMLTextAreaElement
  expect(box).toHaveFocus()
  expect(box.selectionStart).toBe('one two'.length)
  await userEvent.type(box, ' three')
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(await screen.findByText('You added 1 word in under a minute.')).toBeInTheDocument()
  expect(screen.getByText('3 words in total.')).toBeInTheDocument()
})

test('Back to start goes to the start page', async () => {
  const { router } = renderAt(`/write/${ID}?mode=free`)
  await userEvent.type(await screen.findByRole('textbox', { name: 'Write' }), 'hello')
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Back to start' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/'))
})
