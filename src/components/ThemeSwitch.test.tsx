import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { applyTheme, getTheme, resetThemeForTests } from '../lib/prefs'
import { ThemeSwitch } from './ThemeSwitch'

function addThemeMeta(media: string, content: string) {
  const meta = document.createElement('meta')
  meta.name = 'theme-color'
  meta.media = media
  meta.content = content
  document.head.append(meta)
  return meta
}

let lightMeta: HTMLMetaElement
let darkMeta: HTMLMetaElement

beforeEach(() => {
  lightMeta = addThemeMeta('(prefers-color-scheme: light)', '#F7F7F7')
  darkMeta = addThemeMeta('(prefers-color-scheme: dark)', '#151515')
})

afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
  lightMeta.remove()
  darkMeta.remove()
  resetThemeForTests()
})

test('System is selected by default and leaves the theme to the OS', () => {
  render(<ThemeSwitch />)
  expect(screen.getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'true')
  expect(document.documentElement.dataset.theme).toBeUndefined()
})

test('choosing Dark applies and remembers it, and points the browser bar at dark', async () => {
  render(<ThemeSwitch />)
  await userEvent.click(screen.getByRole('button', { name: 'Dark' }))
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(getTheme()).toBe('dark')
  expect(localStorage.getItem('ts.theme')).toBe('dark')
  expect(lightMeta.content).toBe('#151515')
  expect(darkMeta.content).toBe('#151515')
})

test('going back to System hands the theme and the browser bar back to the OS', async () => {
  render(<ThemeSwitch />)
  await userEvent.click(screen.getByRole('button', { name: 'Light' }))
  await userEvent.click(screen.getByRole('button', { name: 'System' }))
  expect(document.documentElement.dataset.theme).toBeUndefined()
  expect(lightMeta.content).toBe('#F7F7F7')
  expect(darkMeta.content).toBe('#151515')
})

test('a stored theme survives a reload', () => {
  localStorage.setItem('ts.theme', 'light')
  applyTheme(getTheme())
  expect(document.documentElement.dataset.theme).toBe('light')
})

test('an unknown stored value falls back to System', () => {
  localStorage.setItem('ts.theme', 'sepia')
  expect(getTheme()).toBe('system')
})

test('the chosen theme is bold and underlined, with no "(current)"', async () => {
  const isMarked = (el: HTMLElement) =>
    el.classList.contains('font-bold') && el.querySelector('span')!.classList.contains('bg-[length:100%_1px]')
  render(<ThemeSwitch />)
  expect(isMarked(screen.getByRole('button', { name: 'System' }))).toBe(true)
  expect(isMarked(screen.getByRole('button', { name: 'Dark' }))).toBe(false)
  await userEvent.click(screen.getByRole('button', { name: 'Dark' }))
  expect(isMarked(screen.getByRole('button', { name: 'Dark' }))).toBe(true)
  expect(isMarked(screen.getByRole('button', { name: 'System' }))).toBe(false)
  expect(screen.queryByText(/current/)).not.toBeInTheDocument()
})
