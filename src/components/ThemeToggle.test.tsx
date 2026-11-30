import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getTheme, resetThemeForTests, setTheme } from '../lib/prefs'
import { ThemeToggle } from './ThemeToggle'

function pretendOs(dark: boolean) {
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: media.includes('prefers-color-scheme: dark') ? dark : false,
    media,
    addEventListener() {},
    removeEventListener() {},
  }))
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  delete document.documentElement.dataset.theme
  resetThemeForTests()
})

test('on System with a light OS it shows the light icon and offers dark', () => {
  pretendOs(false)
  const { container } = render(<ThemeToggle />)
  expect(screen.getByRole('button', { name: 'Switch to dark theme' })).toBeInTheDocument()
  expect(container.querySelector('[data-icon]')).toHaveAttribute('data-icon', 'light')
})

test('on System with a dark OS, a click pins light', async () => {
  pretendOs(true)
  render(<ThemeToggle />)
  await userEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }))
  expect(getTheme()).toBe('light')
  expect(document.documentElement.dataset.theme).toBe('light')
})

test('each click flips between light and dark, and the icon follows', async () => {
  pretendOs(false)
  setTheme('light')
  const { container } = render(<ThemeToggle />)
  await userEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }))
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(container.querySelector('[data-icon]')).toHaveAttribute('data-icon', 'dark')
  await userEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }))
  expect(getTheme()).toBe('light')
  expect(container.querySelector('[data-icon]')).toHaveAttribute('data-icon', 'light')
})
