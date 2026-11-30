import { fireEvent, render, screen } from '@testing-library/react'
import { getTextSize, resetTextSizeForTests } from '../lib/prefs'
import { TextSizeSlider } from './TextSizeSlider'

afterEach(() => {
  localStorage.clear()
  resetTextSizeForTests()
  document.documentElement.style.removeProperty('--text-size-desktop')
})

test('starts at 20px with seven stops, and moving it sets, stores and applies the size', () => {
  const { container } = render(<TextSizeSlider />)
  const slider = screen.getByRole('slider', { name: 'Text size' })
  expect(slider).toHaveAttribute('min', '0')
  expect(slider).toHaveAttribute('max', '6')
  expect(slider).toHaveValue('3')
  expect(slider).toHaveAttribute('aria-valuetext', '20 pixels')
  expect(container.querySelectorAll('.rounded-full[style]')).toHaveLength(7)
  expect(screen.getByText('20px')).toBeInTheDocument()

  fireEvent.change(slider, { target: { value: '6' } })
  expect(getTextSize()).toBe(26)
  expect(localStorage.getItem('ts.textSize')).toBe('26')
  expect(document.documentElement.style.getPropertyValue('--text-size-desktop')).toBe('1.625rem')
  expect(screen.getByText('26px')).toBeInTheDocument()

  fireEvent.change(slider, { target: { value: '0' } })
  expect(getTextSize()).toBe(14)
  expect(slider).toHaveAttribute('aria-valuetext', '14 pixels')
})
