import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import type { Entry } from '../db/db'
import { listEntries, saveEntry } from '../db/entries'
import { getSyncKey, setSyncKey, markFailing, markSynced, resetSyncForTests } from '../sync/state'
import { fakeServer } from '../sync/testing'
import { routes } from '../routes'

const KEY = 'test-key'
let server: Awaited<ReturnType<typeof fakeServer>>

function entry(id: string, text: string): Entry {
  return {
    id,
    createdAt: 1000,
    updatedAt: 1000,
    text,
    mode: 'free',
    promptHidden: true,
    activeMs: 0,
  }
}

function renderSync(path = '/sync') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

const CODE = /^[A-Z0-9]{3}-[A-Z0-9]{3}$/

beforeEach(async () => {
  resetSyncForTests()
  server = await fakeServer(KEY)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  resetSyncForTests()
})

test('not syncing: shows "Not syncing." and both actions', async () => {
  renderSync()
  expect(await screen.findByText('Not syncing.')).toBeInTheDocument()
  expect(screen.getByText('Start on your phone, finish at your desk.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sync with another device' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'I have a code' })).toBeInTheDocument()
})

test('first device: wrong setup word is refused, right one shows a code', async () => {
  const user = userEvent.setup()
  renderSync()
  await user.click(await screen.findByRole('button', { name: 'Sync with another device' }))
  await user.type(screen.getByLabelText('Setup word'), 'nope{Enter}')
  expect(await screen.findByText("That setup word isn't right.")).toBeInTheDocument()
  expect(getSyncKey()).toBeNull()

  await user.clear(screen.getByLabelText('Setup word'))
  await user.type(screen.getByLabelText('Setup word'), 'test-secret{Enter}')
  expect(await screen.findByText(CODE)).toBeInTheDocument()
  expect(screen.getByText('Valid for 10 minutes.')).toBeInTheDocument()
  expect(screen.getByText('Type this on your other device:')).toBeInTheDocument()
  expect(getSyncKey()).not.toBeNull()
})

test('first device sends its entries up once it has the space', async () => {
  const user = userEvent.setup()
  await saveEntry(entry('mine', 'from here'))
  renderSync()
  await user.click(await screen.findByRole('button', { name: 'Sync with another device' }))
  await user.type(screen.getByLabelText('Setup word'), 'test-secret{Enter}')
  await screen.findByText(CODE)
  const key = getSyncKey()!
  const res = await fetch('/api/sync?since=0&limit=200', {
    headers: { Authorization: `Bearer ${key}` },
  })
  const page = (await res.json()) as { entries: { data: Entry }[] }
  expect(page.entries.map((e) => e.data.text)).toEqual(['from here'])
})

test('too many setup tries says to wait', async () => {
  const user = userEvent.setup()
  server.env.PAIR_LIMITER.limit = async () => ({ success: false })
  renderSync()
  await user.click(await screen.findByRole('button', { name: 'Sync with another device' }))
  await user.type(screen.getByLabelText('Setup word'), 'x{Enter}')
  expect(await screen.findByText('Too many tries. Wait a minute and try again.')).toBeInTheDocument()
})

test('a code is claimed elsewhere: the page switches to "Syncing with your other devices."', async () => {
  setSyncKey(KEY)
  vi.useFakeTimers({
    toFake: ['setInterval', 'clearInterval'],
    shouldAdvanceTime: true,
  })
  const user = userEvent.setup({
    advanceTimers: (ms) => vi.advanceTimersByTime(ms),
  })
  renderSync()
  await user.click(await screen.findByRole('button', { name: 'Add another device' }))
  const code = (await screen.findByText(CODE)).textContent!
  const claim = await fetch('/api/pair/claim', {
    method: 'POST',
    body: JSON.stringify({ code }),
  })
  expect(claim.status).toBe(200)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3100)
  })
  expect(await screen.findByText('Syncing with your other devices.')).toBeInTheDocument()
  expect(screen.queryByText(CODE)).toBeNull()
})

test('an expired code offers a new one', async () => {
  setSyncKey(KEY)
  vi.useFakeTimers({
    toFake: ['setInterval', 'clearInterval'],
    shouldAdvanceTime: true,
  })
  const user = userEvent.setup({
    advanceTimers: (ms) => vi.advanceTimersByTime(ms),
  })
  renderSync()
  await user.click(await screen.findByRole('button', { name: 'Add another device' }))
  await screen.findByText(CODE)
  const realNow = Date.now
  vi.spyOn(Date, 'now').mockImplementation(() => realNow() + 11 * 60_000)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3100)
  })
  expect(await screen.findByText('That code ran out. Make a new one.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Make a new code' }))
  expect(await screen.findByText(CODE)).toBeInTheDocument()
})

test("I have a code: typing it (any case, no dash) joins and the other side's entries appear", async () => {
  const user = userEvent.setup()
  await server.phone.push([{ data: entry('p', 'from the phone'), baseRev: null }])
  const codeRes = await fetch('/api/pair', {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}` },
  })
  const { code } = (await codeRes.json()) as { code: string }
  renderSync()
  await user.click(await screen.findByRole('button', { name: 'I have a code' }))
  await user.type(screen.getByLabelText('Code'), code.replace('-', '').toLowerCase() + '{Enter}')
  expect(await screen.findByText('Syncing with your other devices.')).toBeInTheDocument()
  expect(getSyncKey()).toBe(KEY)
  expect((await listEntries()).map((e) => e.text)).toEqual(['from the phone'])
})

test('a wrong code says it did not work', async () => {
  const user = userEvent.setup()
  renderSync()
  await user.click(await screen.findByRole('button', { name: 'I have a code' }))
  await user.type(screen.getByLabelText('Code'), 'AAA-AAA{Enter}')
  expect(await screen.findByText("That code didn't work. Codes last 10 minutes.")).toBeInTheDocument()
  expect(getSyncKey()).toBeNull()
})

test('already syncing elsewhere: a code from another space asks before switching', async () => {
  const user = userEvent.setup()
  await saveEntry(entry('mine', 'from here'))
  setSyncKey('some-other-key')
  const codeRes = await fetch('/api/pair', {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}` },
  })
  const { code } = (await codeRes.json()) as { code: string }
  renderSync()
  await user.click(await screen.findByRole('button', { name: 'I have a code' }))
  await user.type(screen.getByLabelText('Code'), `${code}{Enter}`)
  expect(
    await screen.findByText("This device will switch to the other device's sync. Your entries come along."),
  ).toBeInTheDocument()
  expect(getSyncKey()).toBe('some-other-key')
  await user.click(screen.getByRole('button', { name: 'Switch' }))
  await waitFor(() => expect(getSyncKey()).toBe(KEY))
  await waitFor(async () =>
    expect([...(await server.phone.all()).values()].map((r) => r.data.text)).toEqual(['from here']),
  )
})

test('Stop syncing on this device forgets the key and keeps entries', async () => {
  const user = userEvent.setup()
  await saveEntry(entry('mine', 'from here'))
  setSyncKey(KEY)
  markSynced(Date.now())
  renderSync()
  await user.click(await screen.findByRole('button', { name: 'Stop syncing on this device' }))
  expect(await screen.findByText('Not syncing.')).toBeInTheDocument()
  expect(getSyncKey()).toBeNull()
  expect((await listEntries()).map((e) => e.text)).toEqual(['from here'])
})

test('syncing shows when it last synced; failing shows the server line', async () => {
  setSyncKey(KEY)
  markSynced(Date.now())
  renderSync()
  expect(await screen.findByText('Syncing with your other devices.')).toBeInTheDocument()
  expect(screen.getByText(/^Last synced just now\.$/)).toBeInTheDocument()
  act(() => markFailing())
  expect(await screen.findByText("Couldn't reach the server. Will try again.")).toBeInTheDocument()
})
