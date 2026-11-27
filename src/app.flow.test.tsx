import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { routes } from './routes'

test('start → write with a prompt → Done → history', async () => {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/'] })} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Give me something to type about' }))
  await userEvent.type(await screen.findByRole('textbox', { name: 'Write' }), 'three small words')
  await userEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(await screen.findByText('You wrote 3 words in under a minute.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Back to start' }))
  await userEvent.click(await screen.findByRole('link', { name: 'History' }))
  const list = await screen.findByRole('list')
  expect(await within(list).findByRole('link', { name: /three small words/ })).toBeInTheDocument()
  expect(within(list).getAllByRole('listitem')).toHaveLength(1)
})
