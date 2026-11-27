import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFont } from '../lib/prefs'
import { FontSwitch } from './FontSwitch'

afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.font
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
