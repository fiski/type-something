import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { buildExport } from '../db/backup'
import { db, type Entry } from '../db/db'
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
  expect(link).toHaveAttribute('href', '/read/a')
  const row = link.closest('li')!
  expect(within(row).getByText('5 words')).toBeInTheDocument()
  expect(within(row).getByText('A visible prompt')).toBeInTheDocument()
  expect(screen.getByText('1 word')).toBeInTheDocument()
  expect(screen.queryByText('A hidden prompt')).not.toBeInTheDocument()
})

test('a row shows when it was started, and when it was last edited if that was over an hour later', async () => {
  await add('a', 'started yesterday', new Date(2026, 10, 26, 8))
  await saveEntry({ ...(await getEntry('a'))!, text: 'started yesterday, edited today' }, new Date(2026, 10, 27, 9, 10).getTime())
  await add('b', 'one sitting', new Date(2026, 10, 27, 8))
  await saveEntry({ ...(await getEntry('b'))!, text: 'one sitting, still going' }, new Date(2026, 10, 27, 8, 40).getTime())
  // Written before edits were tracked: stored straight, so saveEntry can't stamp editedAt.
  const before = new Date(2026, 10, 27, 7).getTime()
  await db.entries.put({ ...newDraft('free', before, 'c'), text: 'from before', updatedAt: NOW.getTime() })
  renderHistory()
  const meta = async (name: RegExp) => (await screen.findByRole('link', { name })).closest('li')!.querySelector('p')!.textContent
  expect(await meta(/started yesterday/)).toBe('08:00 · edited Today, 09:10 · 4 words')
  expect(await meta(/one sitting/)).toBe('08:00 · 4 words')
  expect(await meta(/from before/)).toBe('07:00 · 2 words')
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

function captureDownloads() {
  const blobs: Blob[] = []
  Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => (blobs.push(b), 'blob:x')), revokeObjectURL: vi.fn() })
  const names: string[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download)
  })
  return { names, blobs }
}

test('Export JSON downloads a dated backup file', async () => {
  await add('a', 'hello', new Date(2026, 10, 27, 8))
  const { names, blobs } = captureDownloads()
  renderHistory()
  await screen.findByText('hello')
  await userEvent.click(screen.getByRole('button', { name: 'Export JSON' }))
  await waitFor(() => expect(names).toEqual(['scribodie-2026-11-27.json']))
  expect(JSON.parse(await blobs[0].text()).entries).toHaveLength(1)
})

test('Export Markdown downloads every entry in one readable file', async () => {
  await add('a', 'older', new Date(2026, 10, 26, 8))
  await add('b', 'newer', new Date(2026, 10, 27, 8))
  const { names, blobs } = captureDownloads()
  renderHistory()
  await screen.findByText('newer')
  await userEvent.click(screen.getByRole('button', { name: 'Export Markdown' }))
  await waitFor(() => expect(names).toEqual(['scribodie-2026-11-27.md']))
  const md = await blobs[0].text()
  expect(md.indexOf('older')).toBeLessThan(md.indexOf('newer'))
  expect(md).toContain('## Fri 27 Nov 2026, 08:00')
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

test('Import says when it kept both versions of an entry', async () => {
  await add('a', 'written here', new Date(2026, 10, 27, 8))
  const file = buildExport([{ ...newDraft('free', new Date(2026, 10, 27, 7).getTime(), 'a'), text: 'written there', updatedAt: NOW.getTime() }])
  renderHistory()
  await screen.findByText('written here')
  await userEvent.upload(screen.getByLabelText('Import file'), new File([JSON.stringify(file)], 'b.json', { type: 'application/json' }))
  expect(await screen.findByRole('status')).toHaveTextContent(
    'Imported 1 entry. It had changed here too, so both versions are kept.',
  )
  expect(await screen.findByText('written there')).toBeInTheDocument()
  expect(screen.getByText('written here')).toBeInTheDocument()
})

test('Import of a bad file explains and changes nothing', async () => {
  await add('a', 'mine', new Date(2026, 10, 27, 8))
  renderHistory()
  await screen.findByText('mine')
  await userEvent.upload(screen.getByLabelText('Import file'), new File(['{}'], 'bad.json', { type: 'application/json' }))
  expect(await screen.findByRole('status')).toHaveTextContent("This file isn't a scribodie backup.")
  expect(await listEntries()).toHaveLength(1)
})

test('search filters entries by their text or visible prompt, ignoring case', async () => {
  await add('a', 'walk by the river', new Date(2026, 10, 27, 8))
  await add('b', 'coffee notes\nthe River was high today', new Date(2026, 10, 26, 8))
  await add('c', 'unrelated', new Date(2026, 10, 25, 8), {
    mode: 'prompted', promptId: 'p', promptText: 'Describe a river', promptHidden: false,
  })
  await add('d', 'secret', new Date(2026, 10, 24, 8), { promptId: 'q', promptText: 'A river, hidden', promptHidden: true })
  renderHistory()
  await screen.findByText('walk by the river')
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'RIVER')
  expect(screen.getByText('walk by the river')).toBeInTheDocument()
  expect(screen.getByText('coffee notes')).toBeInTheDocument()
  expect(screen.getByText('unrelated')).toBeInTheDocument()
  expect(screen.queryByText('secret')).not.toBeInTheDocument()
  // A match below the first line shows where it is.
  expect(screen.getByText(/the River was high today/)).toBeInTheDocument()
  expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(3)
})

test('search with no matches says so, and Escape clears it', async () => {
  await add('a', 'hello', new Date(2026, 10, 27, 8))
  renderHistory()
  await screen.findByText('hello')
  const box = screen.getByRole('searchbox', { name: 'Search' })
  await userEvent.type(box, 'zebra')
  expect(screen.queryByText('hello')).not.toBeInTheDocument()
  expect(screen.getByText('Nothing matches "zebra".')).toBeInTheDocument()
  await userEvent.keyboard('{Escape}')
  expect(box).toHaveValue('')
  expect(screen.getByText('hello')).toBeInTheDocument()
})

test('no search box until there is something to search', async () => {
  renderHistory()
  await screen.findByText('Nothing here yet.')
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
})

test('empty state invites you to start', async () => {
  renderHistory()
  expect(await screen.findByText('Nothing here yet.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Start writing' })).toHaveAttribute('href', '/')
})

test('has a Sync link to /sync', async () => {
  renderHistory()
  expect(await screen.findByRole('link', { name: 'Sync' })).toHaveAttribute('href', '/sync')
})
