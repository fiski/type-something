import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { getEntry, markFinished, newDraft, saveEntry } from '../db/entries'
import { promptOfTheDay } from '../prompts/prompts'
import { routes } from '../routes'

function renderAt(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

test('shows the two ways in and a link to history', async () => {
  renderAt()
  expect(await screen.findByRole('heading', { name: 'scribodie' })).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Just type something' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Give me something to type about' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'History' })).toHaveAttribute('href', '/history')
})

test('"Give me something to type about" opens a new entry in prompted mode', async () => {
  const router = renderAt()
  await userEvent.click(await screen.findByRole('button', { name: 'Give me something to type about' }))
  const { pathname, search } = router.state.location
  expect(pathname).toMatch(/^\/write\/[0-9a-f-]{36}$/)
  expect(search).toBe('?mode=prompted')
})

// A phone opens its keyboard only for a tap on a text box, so the first line is one there too.
test('on a phone, the first line is a text box with a blinking bar, waiting for a tap', async () => {
  const { container } = render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/'] })} />)
  const box = await screen.findByRole('textbox', { name: 'Just type something' })
  expect(box).not.toHaveFocus()
  expect(container.querySelector('.animate-caret-blink')).toBeInTheDocument()
  await userEvent.click(box)
  expect(box).toHaveFocus()
  expect(container.querySelector('.animate-caret-blink')).toBeInTheDocument()
})

test('on a phone, typing there starts a free entry with that text, still focused', async () => {
  const router = renderAt()
  await userEvent.type(await screen.findByRole('textbox', { name: 'Just type something' }), 'Hi')
  expect(router.state.location.search).toBe('?mode=free')
  const canvas = await screen.findByRole('textbox', { name: 'Write' })
  expect(canvas).toHaveValue('Hi')
  expect(canvas).toHaveFocus()
})

test('no Continue link without an unfinished entry', async () => {
  const d = newDraft('free')
  await saveEntry({ ...d, text: 'done already' })
  await markFinished(d.id)
  renderAt()
  await screen.findByRole('heading', { name: 'scribodie' })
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

/** A desktop-sized window with a mouse: every media query matches. */
function pretendDesktop() {
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} }))
}
afterEach(() => vi.unstubAllGlobals())

test('on a desktop, the first line is a focused text box', async () => {
  pretendDesktop()
  renderAt()
  const box = await screen.findByRole('textbox', { name: 'Just start typing something' })
  expect(box).toHaveFocus()
  expect(screen.getByRole('button', { name: 'Give me something to type about' })).toBeInTheDocument()
})

test('typing there starts a free entry with that text, and no keystroke is lost on the way', async () => {
  pretendDesktop()
  const router = renderAt()
  await userEvent.type(await screen.findByRole('textbox', { name: 'Just start typing something' }), 'Hello')
  expect(router.state.location.pathname).toMatch(/^\/write\/[0-9a-f-]{36}$/)
  expect(router.state.location.search).toBe('?mode=free')
  const canvas = await screen.findByRole('textbox', { name: 'Write' })
  expect(canvas).toHaveValue('Hello')
  expect(canvas).toHaveFocus()
  expect((canvas as HTMLTextAreaElement).selectionStart).toBe(5)
  const id = router.state.location.pathname.split('/').pop()!
  await waitFor(async () => expect((await getEntry(id))?.text).toBe('Hello'), { timeout: 1500 })
})

test('the start text is handed over once: reloading the entry opens what was saved', async () => {
  pretendDesktop()
  const router = renderAt()
  await userEvent.type(await screen.findByRole('textbox', { name: 'Just start typing something' }), 'Hello')
  const id = router.state.location.pathname.split('/').pop()!
  await waitFor(async () => expect((await getEntry(id))?.text).toBe('Hello'), { timeout: 1500 })
  // A reload or Back keeps the history entry's state; the seed must not come back over the saved text.
  expect(router.state.location.state).toBeNull()
})

test('Done counts every word of an entry started there, the first one too', async () => {
  pretendDesktop()
  renderAt()
  await userEvent.type(await screen.findByRole('textbox', { name: 'Just start typing something' }), 'I went home')
  await userEvent.click(await screen.findByRole('button', { name: 'Done' }))
  expect(await screen.findByText('You wrote 3 words in under a minute.')).toBeInTheDocument()
})

test('pasting there carries the whole paste', async () => {
  pretendDesktop()
  renderAt()
  await userEvent.click(await screen.findByRole('textbox', { name: 'Just start typing something' }))
  await userEvent.paste('Hello there')
  expect(await screen.findByRole('textbox', { name: 'Write' })).toHaveValue('Hello there')
})

test('a composition is carried whole, not started on its first fragment', async () => {
  pretendDesktop()
  const router = renderAt()
  const box = await screen.findByRole('textbox', { name: 'Just start typing something' })
  fireEvent.compositionStart(box)
  fireEvent.change(box, { target: { value: 'か' } })
  expect(router.state.location.pathname).toBe('/')
  fireEvent.change(box, { target: { value: 'かな' } })
  expect(router.state.location.pathname).toBe('/')
  fireEvent.compositionEnd(box)
  expect(await screen.findByRole('textbox', { name: 'Write' })).toHaveValue('かな')
})

test('a blinking bar marks the focused box as ready, and goes when it loses focus', async () => {
  pretendDesktop()
  const { container } = render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/'] })} />)
  const box = await screen.findByRole('textbox', { name: 'Just start typing something' })
  expect(box).toHaveFocus()
  expect(container.querySelector('.animate-caret-blink')).toBeInTheDocument()
  box.blur()
  await waitFor(() => expect(container.querySelector('.animate-caret-blink')).not.toBeInTheDocument())
})

test('on a desktop, a click anywhere else on the page leaves the box focused', async () => {
  pretendDesktop()
  renderAt()
  const box = await screen.findByRole('textbox', { name: 'Just start typing something' })
  expect(box).toHaveFocus()
  await userEvent.click(document.body)
  expect(box).toHaveFocus()
  await userEvent.click(screen.getByRole('heading', { name: 'scribodie' }))
  expect(box).toHaveFocus()
  await userEvent.click(screen.getByRole('button', { name: /Switch to / }))
  expect(box).toHaveFocus()
})

describe('on a desktop with a mouse', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (media: string) => ({ matches: true, media, addEventListener() {}, removeEventListener() {} }))
  })
  afterEach(() => vi.unstubAllGlobals())

  test('the top bar stays out of sight until the mouse moves', async () => {
    renderAt()
    const controls = await screen.findByTestId('controls')
    expect(controls).toHaveAttribute('data-faded', 'true')
    expect(controls).toHaveClass('opacity-0')
    fireEvent.mouseMove(window)
    expect(controls).toHaveAttribute('data-faded', 'false')
    expect(controls).toHaveClass('opacity-100')
  })

  test('the top bar holds the font switch and the theme toggle', async () => {
    renderAt()
    const controls = await screen.findByTestId('controls')
    expect(within(controls).getByRole('button', { name: 'Duo' })).toBeInTheDocument()
    expect(within(controls).getByRole('button', { name: /switch to (light|dark) theme/i })).toBeInTheDocument()
  })

  test('the top bar holds the Focus toggle, which turns focus on and off', async () => {
    renderAt()
    const controls = await screen.findByTestId('controls')
    const focus = within(controls).getByRole('button', { name: 'Focus' })
    const before = focus.getAttribute('aria-pressed')
    await userEvent.click(focus)
    expect(focus).not.toHaveAttribute('aria-pressed', before!)
    expect(screen.getByRole('textbox', { name: 'Just start typing something' })).toHaveFocus()
  })

  test('Aa opens the writing settings and closes them again, keys back in the box', async () => {
    renderAt()
    const controls = await screen.findByTestId('controls')
    const box = screen.getByRole('textbox', { name: 'Just start typing something' })
    const aa = within(controls).getByRole('button', { name: 'Writing settings' })
    await userEvent.click(aa)
    const panel = screen.getByRole('dialog', { name: 'Writing settings' })
    expect(within(panel).getByRole('slider', { name: 'Text size' })).toBeInTheDocument()
    expect(within(panel).getByRole('radiogroup', { name: 'Focus' })).toBeInTheDocument()
    expect(box).toHaveFocus()
    await userEvent.click(aa)
    expect(screen.queryByRole('dialog', { name: 'Writing settings' })).toBeNull()
    expect(box).toHaveFocus()
  })

  test('the top bar holds a link to history', async () => {
    renderAt()
    const controls = await screen.findByTestId('controls')
    expect(within(controls).getByRole('link', { name: 'History' })).toHaveAttribute('href', '/history')
  })

  test('Nudge me offers the prompt of the day, which opens a prompted entry with it', async () => {
    const router = renderAt()
    const controls = await screen.findByTestId('controls')
    await userEvent.click(within(controls).getByRole('button', { name: 'Nudge me' }))
    const menu = screen.getByRole('dialog', { name: 'Nudge options' })
    await userEvent.click(within(menu).getByRole('button', { name: 'Prompt of the day' }))
    const { pathname, search } = router.state.location
    expect(pathname).toMatch(/^\/write\/[0-9a-f-]{36}$/)
    expect(search).toBe(`?mode=prompted&prompt=${encodeURIComponent(promptOfTheDay(new Date()).id)}`)
  })

  test('Nudge me, Something else opens a prompted entry with a prompt', async () => {
    const router = renderAt()
    const controls = await screen.findByTestId('controls')
    await userEvent.click(within(controls).getByRole('button', { name: 'Nudge me' }))
    await userEvent.click(screen.getByRole('button', { name: 'Something else' }))
    expect(router.state.location.search).toMatch(/^\?mode=prompted&prompt=.+/)
    expect(await screen.findByRole('textbox', { name: 'Write' })).toBeInTheDocument()
  })

  test('closing Nudge me gives the keys back to the box', async () => {
    renderAt()
    const controls = await screen.findByTestId('controls')
    const nudge = within(controls).getByRole('button', { name: 'Nudge me' })
    await userEvent.click(nudge)
    await userEvent.click(nudge)
    expect(screen.queryByRole('dialog', { name: 'Nudge options' })).toBeNull()
    expect(screen.getByRole('textbox', { name: 'Just start typing something' })).toHaveFocus()
  })
})

test('on a phone, there is no top bar on the start screen', async () => {
  renderAt()
  await screen.findByRole('heading', { name: 'scribodie' })
  expect(screen.queryByTestId('controls')).toBeNull()
})

test('with writing kept, the start page asks the browser to keep it; with none, it does not', async () => {
  const persist = vi.fn().mockResolvedValue(true)
  Object.defineProperty(navigator, 'storage', { value: { persist }, configurable: true })
  const first = render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/'] })} />)
  await screen.findByRole('textbox', { name: 'Just type something' })
  await new Promise((r) => setTimeout(r, 50))
  expect(persist).not.toHaveBeenCalled()
  first.unmount()
  await saveEntry({ ...newDraft('free', 1, 'a'), text: 'kept' }, 1)
  renderAt()
  await waitFor(() => expect(persist).toHaveBeenCalledTimes(1))
})

test("today's prompt is on the start page, and opens a prompted entry with it", async () => {
  const today = promptOfTheDay(new Date())
  const router = renderAt()
  await userEvent.click(await screen.findByRole('link', { name: `Today: ${today.text}` }))
  expect(router.state.location.pathname).toMatch(/^\/write\/[0-9a-f-]{36}$/)
  expect(router.state.location.search).toBe(`?mode=prompted&prompt=${encodeURIComponent(today.id)}`)
  expect(await screen.findByText(today.text)).toBeInTheDocument()
})

test("once something is written to today's prompt today, the line steps aside", async () => {
  const today = promptOfTheDay(new Date())
  await saveEntry({ ...newDraft('prompted', Date.now(), 'a', Math.random, today.id), text: 'done it' })
  renderAt()
  await screen.findByRole('link', { name: 'History' })
  await waitFor(() => expect(screen.queryByRole('link', { name: /^Today:/ })).not.toBeInTheDocument())
})
