import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { deleteEntry, getEntry, newDraft, saveEntry } from '../db/entries'
import { routes } from '../routes'

const NOW = new Date(2026, 10, 27, 15)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: ['/history', path], initialIndex: 1 })
  render(<RouterProvider router={router} />)
  return router
}

test('the footer says when it was last edited, if that was over an hour after it was started', async () => {
  const created = new Date(2026, 10, 26, 9, 5).getTime()
  await saveEntry({ ...newDraft('free', created, 'a'), text: 'one two' }, created)
  await saveEntry({ ...newDraft('free', created, 'a'), text: 'one two three four' }, new Date(2026, 10, 27, 10).getTime())
  renderAt('/read/a')
  expect(await screen.findByText('4 words · Yesterday, 09:05 · edited Today, 10:00')).toBeInTheDocument()
})

test('shows the whole text, the visible prompt, word count and when, with nothing to type into', async () => {
  const created = new Date(2026, 10, 26, 9, 5).getTime()
  await saveEntry(
    { ...newDraft('prompted', created, 'a'), text: 'first line\n\nsecond paragraph', promptText: 'What did you see?', promptHidden: false },
    created,
  )
  renderAt('/read/a')
  expect(await screen.findByText(/second paragraph/)).toBeInTheDocument()
  expect(screen.getByText('What did you see?')).toBeInTheDocument()
  expect(screen.getByText('4 words · Yesterday, 09:05')).toBeInTheDocument()
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
})

test('a hidden prompt stays hidden', async () => {
  await saveEntry({ ...newDraft('free', 1, 'a'), text: 'words', promptText: 'Secret prompt', promptHidden: true }, 1)
  renderAt('/read/a')
  await screen.findByText('words')
  expect(screen.queryByText('Secret prompt')).not.toBeInTheDocument()
})

test('Edit opens the entry on the canvas; Back goes to history', async () => {
  await saveEntry({ ...newDraft('free', 1, 'a'), text: 'words' }, 1)
  const router = renderAt('/read/a')
  await userEvent.click(await screen.findByRole('link', { name: 'Edit' }))
  expect(router.state.location.pathname).toBe('/write/a')
  expect(await screen.findByRole('textbox', { name: 'Write' })).toHaveValue('words')
  await router.navigate('/read/a')
  await userEvent.click(await screen.findByRole('link', { name: 'Back' }))
  expect(router.state.location.pathname).toBe('/history')
})

test('reading does not change the entry', async () => {
  await saveEntry({ ...newDraft('free', 1, 'a'), text: 'words' }, 50)
  renderAt('/read/a')
  await screen.findByText('words')
  expect((await getEntry('a'))?.updatedAt).toBe(50)
})

test.each([
  ['an unknown id', async () => {}],
  ['a deleted entry', async () => {
    await saveEntry({ ...newDraft('free', 1, 'gone'), text: 'words' }, 1)
    await deleteEntry('gone', 2)
  }],
])('%s goes back to history', async (_, setup) => {
  await setup()
  const router = renderAt('/read/gone')
  await waitFor(() => expect(router.state.location.pathname).toBe('/history'))
})

test('Download saves this entry as its own Markdown file', async () => {
  await saveEntry({ ...newDraft('free', new Date(2026, 10, 26, 9, 5).getTime(), 'a'), text: 'Rain all day' }, 1)
  const blobs: Blob[] = []
  Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => (blobs.push(b), 'blob:x')), revokeObjectURL: vi.fn() })
  let name = ''
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    name = this.download
  })
  renderAt('/read/a')
  await userEvent.click(await screen.findByRole('button', { name: 'Download' }))
  expect(name).toBe('2026-11-26-rain-all-day.md')
  expect(await blobs[0].text()).toBe('# Thu 26 Nov 2026, 09:05\n\nRain all day\n')
  click.mockRestore()
})
