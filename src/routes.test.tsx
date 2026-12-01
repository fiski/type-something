import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { routes } from './routes'

test.each([
  ['/', /type something/i],
  ['/history', /history/i],
  ['/write/abc?mode=free', /write/i],
  ['/sync', /sync/i],
  ['/read/abc', /history/i],
])('route %s renders', async (path, heading) => {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />)
  expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
})
