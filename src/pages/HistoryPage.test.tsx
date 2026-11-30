import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { buildExport } from '../db/backup'
import type { Entry } from '../db/db'
import { getEntry, listEntries, newDraft, saveEntry } from '../db/entries'
import { routes } from '../routes'

const NOW = new Date(2026, 10, 27, 15)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function renderHistory() {
  const router = createMemoryRouter(routes, { initialEntries: ['/history'] })
  render(<RouterProvider router={router} />)
  return router
}

async function add(id: string, text: string, created: Date, over: Partial<Entry> = {}) {
  await saveEntry({ ...newDraft('free', created.getTime(), id), text, ...over }, created.getTime())
}

test('groups entries by day, newest first', async () => {
  await add('a', 'older', new Date(2026, 10, 24, 9))
  await add('b', 'yesterday', new Date(2026, 10, 26, 20))
  await add('c', 'today', new Date(2026, 10, 27, 8))
  renderHistory()
  await screen.findByText('today')
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Today', 'Yesterday', 'Tue 24 Nov'])
})

test('a row shows the first line, word count and visible prompt, and opens the entry', async () => {
  await add('a', 'first line here\nsecond line', new Date(2026, 10, 27, 8), {
    mode: 'prompted', promptId: 'p', promptText: 'A visible prompt', promptHidden: false,
  })
  await add('b', 'one', new Date(2026, 10, 27, 9), { promptId: 'q', promptText: 'A hidden prompt', promptHidden: true })
  renderHistory()
  const link = await screen.findByRole('link', { name: /first line here/ })
  expect(link).toHaveAttribute('href', '/write/a')
  const row = link.closest('li')!
  expect(within(row).getByText('5 words')).toBeInTheDocument()
  expect(within(row).getByText('A visible prompt')).toBeInTheDocument()
  expect(screen.getByText('1 word')).toBeInTheDocument()
  expect(screen.queryByText('A hidden prompt')).not.toBeInTheDocument()
})

test('delete tombstones the entry without asking, and Undo brings it back', async () => {
  await add('a', 'keep me', new Date(2026, 10, 27, 8))
  renderHistory()
  const row = (await screen.findByRole('link', { name: /keep me/ })).closest('li')!
  const confirm = vi.spyOn(window, 'confirm')
  await userEvent.click(within(row).getByRole('button', { name: 'Delete' }))
  expect(confirm).not.toHaveBeenCalled()
  await waitFor(() => expect(screen.queryByRole('link', { name: /keep me/ })).not.toBeInTheDocument())
  expect((await getEntry('a'))?.deletedAt).toEqual(expect.any(Number))
  expect(screen.getByRole('status')).toHaveTextContent('Deleted "keep me"')
  await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(await screen.findByRole('link', { name: /keep me/ })).toBeInTheDocument()
  expect((await getEntry('a'))?.deletedAt).toBeUndefined()
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
})

test('Export all downloads a dated JSON file', async () => {
  await add('a', 'hello', new Date(2026, 10, 27, 8))
  const createObjectURL = vi.fn(() => 'blob:x')
  Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() })
  let downloaded = ''
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloaded = this.download
  })
  renderHistory()
  await screen.findByText('hello')
  await userEvent.click(screen.getByRole('button', { name: 'Export all' }))
  await waitFor(() => expect(downloaded).toBe('type-something-2026-11-27.json'))
  expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob))
})

test('Delete all asks first, then tombstones every entry', async () => {
  await add('a', 'one', new Date(2026, 10, 27, 8))
  await add('b', 'two', new Date(2026, 10, 26, 8))
  renderHistory()
  await screen.findByText('one')
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await userEvent.click(screen.getByRole('button', { name: 'Delete all' }))
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Delete all 2 entries?'))
  expect(screen.getByText('one')).toBeInTheDocument()
  confirm.mockReturnValue(true)
  await userEvent.click(screen.getByRole('button', { name: 'Delete all' }))
  expect(await screen.findByText('Nothing here yet.')).toBeInTheDocument()
  expect((await getEntry('a'))?.deletedAt).toEqual(expect.any(Number))
  expect((await getEntry('b'))?.deletedAt).toEqual(expect.any(Number))
  expect(screen.queryByRole('button', { name: 'Delete all' })).not.toBeInTheDocument()
  expect(confirm.mock.calls[0][0]).not.toMatch(/undone/)
  expect(screen.getByRole('status')).toHaveTextContent('Deleted 2 entries')
  await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(await screen.findByText('one')).toBeInTheDocument()
  expect(screen.getByText('two')).toBeInTheDocument()
})

test('Import reads a backup file and reports the count', async () => {
  const file = buildExport([
    { ...newDraft('free', NOW.getTime(), 'x'), text: 'imported one' },
    { ...newDraft('free', NOW.getTime(), 'y'), text: 'imported two' },
  ])
  renderHistory()
  await screen.findByText('Nothing here yet.')
  await userEvent.upload(screen.getByLabelText('Import file'), new File([JSON.stringify(file)], 'b.json', { type: 'application/json' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Imported 2 entries.')
  expect(await screen.findByText('imported one')).toBeInTheDocument()
})

test('Import of a bad file explains and changes nothing', async () => {
  await add('a', 'mine', new Date(2026, 10, 27, 8))
  renderHistory()
  await screen.findByText('mine')
  await userEvent.upload(screen.getByLabelText('Import file'), new File(['{}'], 'bad.json', { type: 'application/json' }))
  expect(await screen.findByRole('status')).toHaveTextContent("This file isn't a type something backup.")
  expect(await listEntries()).toHaveLength(1)
})

test('empty state invites you to start', async () => {
  renderHistory()
  expect(await screen.findByText('Nothing here yet.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Start writing' })).toHaveAttribute('href', '/')
})
