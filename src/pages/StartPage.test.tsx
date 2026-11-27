import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { markFinished, newDraft, saveEntry } from '../db/entries'
import { routes } from '../routes'

function renderAt(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

test('shows the two ways in and a link to history', async () => {
  renderAt()
  expect(await screen.findByRole('heading', { name: 'type something' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Just type something' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Give me something to type about' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'History' })).toHaveAttribute('href', '/history')
})

test.each([
  ['Give me something to type about', 'prompted'],
  ['Just type something', 'free'],
])('"%s" opens a new entry in %s mode', async (label, mode) => {
  const router = renderAt()
  await userEvent.click(await screen.findByRole('button', { name: label }))
  const { pathname, search } = router.state.location
  expect(pathname).toMatch(/^\/write\/[0-9a-f-]{36}$/)
  expect(search).toBe(`?mode=${mode}`)
})

test('no Continue link without an unfinished entry', async () => {
  const d = newDraft('free')
  await saveEntry({ ...d, text: 'done already' })
  await markFinished(d.id)
  renderAt()
  await screen.findByRole('heading', { name: 'type something' })
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('link', { name: /continue/i })).not.toBeInTheDocument()
})

test('Continue link shows the first line of the unfinished entry', async () => {
  const d = newDraft('free')
  await saveEntry({ ...d, text: 'I woke up and the light was strange\nsecond line' })
  renderAt()
  const link = await screen.findByRole('link', { name: 'Continue: "I woke up and the light was strange"' })
  expect(link).toHaveAttribute('href', `/write/${d.id}`)
})

test('Continue truncates a long first line to 60 characters', async () => {
  await saveEntry({ ...newDraft('free'), text: 'a'.repeat(80) })
  renderAt()
  expect(await screen.findByRole('link', { name: `Continue: "${'a'.repeat(60)}…"` })).toBeInTheDocument()
})

test('Continue skips leading blank lines', async () => {
  await saveEntry({ ...newDraft('free'), text: '\n\n  hello there' })
  renderAt()
  expect(await screen.findByRole('link', { name: 'Continue: "hello there"' })).toBeInTheDocument()
})
