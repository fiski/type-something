import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFont, resetFontForTests } from '../lib/prefs'
import { FontSwitch } from './FontSwitch'

afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.font
  resetFontForTests()
})

test('Duo is selected by default', () => {
  render(<FontSwitch />)
  expect(screen.getByRole('button', { name: 'Duo' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Mono' })).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByRole('button', { name: 'Quattro' })).toHaveAttribute('aria-pressed', 'false')
})

test('choosing a font applies and remembers it', async () => {
  render(<FontSwitch />)
  await userEvent.click(screen.getByRole('button', { name: 'Mono' }))
  expect(document.documentElement.dataset.font).toBe('mono')
  expect(getFont()).toBe('mono')
  expect(screen.getByRole('button', { name: 'Mono' })).toHaveAttribute('aria-pressed', 'true')
})

test('two switches stay in step: picking in one shows in both', async () => {
  render(
    <>
      <FontSwitch />
      <FontSwitch />
    </>,
  )
  await userEvent.click(screen.getAllByRole('button', { name: 'Mono' })[1])
  for (const mono of screen.getAllByRole('button', { name: 'Mono' })) expect(mono).toHaveAttribute('aria-pressed', 'true')
  for (const duo of screen.getAllByRole('button', { name: 'Duo' })) expect(duo).toHaveAttribute('aria-pressed', 'false')
})

test('markCurrent shows "(current)" after the chosen font only', async () => {
  render(<FontSwitch markCurrent />)
  expect(screen.getByRole('button', { name: 'Duo' })).toHaveTextContent('Duo (current)')
  expect(screen.getByRole('button', { name: 'Mono' })).toHaveTextContent(/^Mono$/)
  await userEvent.click(screen.getByRole('button', { name: 'Mono' }))
  expect(screen.getByRole('button', { name: 'Mono' })).toHaveTextContent('Mono (current)')
  expect(screen.getByRole('button', { name: 'Duo' })).toHaveTextContent(/^Duo$/)
})

test('without markCurrent there is no "(current)"', () => {
  render(<FontSwitch />)
  expect(screen.queryByText(/current/)).not.toBeInTheDocument()
})
