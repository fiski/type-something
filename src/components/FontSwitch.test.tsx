import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFont, resetFontForTests } from '../lib/prefs'
import { FontSwitch } from './FontSwitch'

afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.font
  resetFontForTests()
  document.head.querySelectorAll('link[data-font-link]').forEach((l) => l.remove())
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

// The chosen font is bold with its underline drawn for good, instead of a "(current)" after it.
const isMarked = (el: HTMLElement) =>
  el.classList.contains('font-bold') && el.querySelector('span')!.classList.contains('bg-[length:100%_1px]')

test('markCurrent bolds and underlines the chosen font only', async () => {
  render(<FontSwitch markCurrent showAll />)
  expect(isMarked(screen.getByRole('button', { name: 'Duo' }))).toBe(true)
  expect(isMarked(screen.getByRole('button', { name: 'Mono' }))).toBe(false)
  await userEvent.click(screen.getByRole('button', { name: 'Lexend' }))
  expect(isMarked(screen.getByRole('button', { name: 'Lexend' }))).toBe(true)
  expect(isMarked(screen.getByRole('button', { name: 'Duo' }))).toBe(false)
  expect(screen.queryByText(/current/)).not.toBeInTheDocument()
})

test('without markCurrent nothing is bolded or underlined', () => {
  render(<FontSwitch />)
  expect(isMarked(screen.getByRole('button', { name: 'Duo' }))).toBe(false)
})

test('compact switch shows only the main fonts by default', () => {
  render(<FontSwitch />)
  expect(screen.queryByRole('button', { name: 'Lexend' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Atkinson' })).toBeNull()
})

test('showAll lists the dyslexia fonts in a named group', () => {
  render(<FontSwitch showAll />)
  const group = screen.getByRole('group', { name: 'For dyslexia' })
  for (const name of ['Atkinson', 'Atkinson Mono', 'Lexend'])
    expect(within(group).getByRole('button', { name })).toHaveAttribute('aria-pressed', 'false')
})

test('picking a dyslexia font in settings shows it, selected, in the top bar', async () => {
  render(
    <>
      <div data-testid="bar">
        <FontSwitch />
      </div>
      <div data-testid="panel">
        <FontSwitch showAll markCurrent />
      </div>
    </>,
  )
  await userEvent.click(within(screen.getByTestId('panel')).getByRole('button', { name: 'Atkinson Mono' }))
  expect(document.documentElement.dataset.font).toBe('atkinson-mono')
  const bar = screen.getByTestId('bar')
  expect(within(bar).getByRole('button', { name: 'Atkinson Mono' })).toHaveAttribute('aria-pressed', 'true')
  expect(within(bar).queryByRole('button', { name: 'Lexend' })).toBeNull()
})

test('picking a main font removes the extra item from the top bar', async () => {
  localStorage.setItem('ts.font', 'lexend')
  render(<FontSwitch />)
  expect(screen.getByRole('button', { name: 'Lexend' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Quattro' }))
  expect(screen.queryByRole('button', { name: 'Lexend' })).toBeNull()
})
